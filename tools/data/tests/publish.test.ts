import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { fixture } from "../../../packages/pokemon-data/tests/fixtures.ts";
import { getMainSeriesGames, resolvePokemon } from "../../../packages/pokemon-data/src/index.ts";
import { main } from "../src/cli.ts";
import { publishSnapshot, republishSnapshot } from "../src/publish.ts";
import {
  canonicalJson,
  digest,
  PUBLIC_ENDPOINT,
  readJson,
  withWriterLock,
  writeJson,
} from "../src/state.ts";
import type { RefreshRun } from "../src/state.ts";
import type {
  PokemonReferences,
  Provenance,
  SearchReferences,
} from "../../../packages/pokemon-data/src/index.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});
async function outputDirectory() {
  const path = await mkdtemp(join(tmpdir(), "pokemon-publish-"));
  directories.push(path);
  return path;
}
const provenance: Provenance = {
  endpoint: "https://graphql.pokeapi.co/v1beta2",
  refreshId: "first",
  schemaRevision: "test-schema",
  operationRevision: "test-query",
  retrievalStartedAt: "2026-10-01T00:00:00.000Z",
  retrievalCompletedAt: "2026-10-01T01:00:00.000Z",
  consistency: "census-counts-and-maxima-matched-not-transactional",
};

// Recreate the pre-projection publisher's content-addressed files and manifest.
async function publishLegacySnapshot(outDir: string) {
  const current = await publishSnapshot(outDir, fixture(), provenance);
  const legacy = {
    ...current,
    schemaVersion: 3,
    files: {
      references: current.files.references,
      games: current.files.games,
      search: current.files.search,
      pokemon: current.files.pokemon,
      evolution: current.files.evolution,
    },
  };
  const assets = [
    legacy.files.references,
    legacy.files.games,
    ...Object.values(legacy.files.search),
    ...Object.values(legacy.files.pokemon),
    ...Object.values(legacy.files.evolution),
  ];
  const prefix = `revisions/${current.datasetRevision}/`;
  legacy.datasetRevision = digest(
    canonicalJson({
      schemaVersion: legacy.schemaVersion,
      files: Object.fromEntries(
        assets.map(({ path, sha256, bytes }) => [path.slice(prefix.length), { sha256, bytes }]),
      ),
    }),
  );
  for (const asset of assets) {
    const contents = await readFile(join(outDir, asset.path));
    asset.path = `revisions/${legacy.datasetRevision}/${asset.path.slice(prefix.length)}`;
    await mkdir(dirname(join(outDir, asset.path)), { recursive: true });
    await writeFile(join(outDir, asset.path), contents);
  }
  await writeJson(join(outDir, "manifest.json"), legacy);
  await rm(join(outDir, "revisions", current.datasetRevision), { recursive: true });
  return legacy;
}

describe("automated dataset refresh", () => {
  it.each([
    { reason: "schema or queries", change: { operationRevision: "old-operations" } },
    { reason: "cache format", change: { formatVersion: -1 } },
    { reason: "endpoint", change: { endpoint: "https://old.invalid/graphql" } },
    {
      reason: "completed run",
      change: { phase: "complete", completedAt: provenance.retrievalCompletedAt },
    },
  ])("starts a new run once after a change to $reason", async ({ change }) => {
    const state = await outputDirectory();
    const active = join(state, "active.json");
    const args = [
      "refresh",
      "--auto",
      "--state-dir",
      state,
      "--out-dir",
      await outputDirectory(),
      "--max-requests",
      "0",
    ];
    expect(await main(args)).toBe(2);
    const original = (await readJson<RefreshRun>(active))!;
    await writeJson(active, { ...original, speciesCursor: 25, speciesPages: [0], ...change });

    expect(await main(args)).toBe(2);
    const restarted = (await readJson<RefreshRun>(active))!;
    expect(restarted.id).not.toBe(original.id);
    expect(restarted).toMatchObject({
      endpoint: PUBLIC_ENDPOINT,
      operationRevision: original.operationRevision,
      formatVersion: original.formatVersion,
      phase: "extracting",
      speciesCursor: 0,
      speciesPages: [],
    });

    const progress = { ...restarted, speciesCursor: 50, speciesPages: [0, 25] };
    await writeJson(active, progress);
    expect(await main(args)).toBe(2);
    expect(await readJson(active)).toEqual(progress);
  });

  it("keeps the existing cooldown, request budget and published snapshot when restarting", async () => {
    const state = await outputDirectory();
    const outDir = await outputDirectory();
    const manifest = await publishSnapshot(outDir, fixture(), provenance);
    const now = Date.now();
    const ledger = {
      version: 1,
      attempts: [now],
      cooldownUntil: now + 3_600_000,
      lastObservedAt: now,
    };
    await writeJson(join(state, "rate.json"), ledger);
    const args = ["refresh", "--auto", "--state-dir", state, "--out-dir", outDir];
    expect(await main([...args, "--max-requests", "0"])).toBe(2);
    const active = join(state, "active.json");
    const run = (await readJson<RefreshRun>(active))!;
    await writeJson(active, { ...run, operationRevision: "old-operations" });

    expect(await main(args)).toBe(2);
    expect((await readJson<RefreshRun>(active))?.id).not.toBe(run.id);
    expect(await readJson(join(state, "rate.json"))).toEqual(ledger);
    expect(await readJson(join(outDir, "manifest.json"))).toEqual(manifest);
  });

  it("requires explicit consent to replace incompatible local work and keeps publish offline", async () => {
    const state = await outputDirectory();
    const args = [
      "--state-dir",
      state,
      "--out-dir",
      await outputDirectory(),
      "--max-requests",
      "0",
    ];
    const active = join(state, "active.json");
    expect(await main(["refresh", ...args])).toBe(2);
    const previous = {
      ...(await readJson<RefreshRun>(active)),
      operationRevision: "old-operations",
    };
    await writeJson(active, previous);

    expect(await main(["refresh", ...args])).toBe(1);
    expect(await main(["publish", ...args])).toBe(1);
    expect(await main(["publish", "--auto", ...args])).toBe(1);
    expect(await main(["refresh", "--auto", "--fresh", ...args])).toBe(1);
    expect(await readJson(active)).toEqual(previous);
    expect(await main(["refresh", "--fresh", ...args])).toBe(2);
    expect((await readJson<RefreshRun>(active))?.id).not.toBe(previous.id);
  });
});

describe("last-good static publication", () => {
  it("publishes separately loadable, integrity-described records and retains previous revisions", async () => {
    const outDir = await outputDirectory();
    const input = fixture();
    const first = await publishSnapshot(outDir, input, provenance);
    const asset = first.files.pokemon["25"];
    expect(asset).toBeDefined();
    if (!asset) throw new Error("Missing species asset");
    const detail = await readFile(join(outDir, asset.path), "utf8");
    expect(JSON.parse(detail).identifier).toBe("pikachu");
    expect(digest(detail)).toBe(asset.sha256);
    expect(Buffer.byteLength(detail)).toBe(asset.bytes);
    input.species[0]!.flavorTexts[0]!.text = "Updated source text";
    const second = await publishSnapshot(outDir, input, { ...provenance, refreshId: "second" });
    expect(second.datasetRevision).not.toBe(first.datasetRevision);
    expect(await readFile(join(outDir, asset.path), "utf8")).toBe(detail);
    expect(JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8")).datasetRevision).toBe(
      second.datasetRevision,
    );
  });

  it("restores omitted browser files when a source-only build republishes the same revision", async () => {
    const outDir = await outputDirectory();
    const manifest = await publishSnapshot(outDir, fixture(), provenance);
    const details = manifest.files.details["25"]!;
    await rm(join(outDir, details.path));
    expect((await republishSnapshot(outDir)).datasetRevision).toBe(manifest.datasetRevision);
    expect(digest(await readFile(join(outDir, details.path), "utf8"))).toBe(details.sha256);
  });

  it("publishes the precomputed main-series games as their own asset", async () => {
    const outDir = await outputDirectory();
    const input = fixture();
    const manifest = await publishSnapshot(outDir, input, provenance);
    const text = await readFile(join(outDir, manifest.files.games.path), "utf8");
    expect(digest(text)).toBe(manifest.files.games.sha256);
    const games = JSON.parse(text);
    expect(games.length).toBeGreaterThan(0);
    expect(games).toEqual(JSON.parse(JSON.stringify(getMainSeriesGames(input.references))));
  });

  it("preserves historical resolution while omitting unneeded browser prose", async () => {
    const outDir = await outputDirectory();
    const input = fixture();
    const names = [
      { languageId: 9, name: "Thunder Stone" },
      { languageId: 5, name: "Pierre Foudre" },
      { languageId: 1, name: "かみなりのいし" },
    ];
    input.references.items = [
      {
        id: 83,
        identifier: "thunder-stone",
        names,
        flavorTexts: [{ languageId: 9, versionGroupId: 25, text: "An evolution stone." }],
        effects: [{ languageId: 9, effect: "Evolves certain Pokémon.", shortEffect: "Evolution." }],
      },
    ];
    input.references.sourceCounts.items = 1;
    const record = input.species[0]!;
    record.evolutions = [
      {
        id: 1,
        evolvedSpeciesId: record.id,
        triggerId: 1,
        versionGroupId: 25,
        isDefault: true,
        conditions: { evolution_item_id: 83 },
      },
    ];
    record.sourceCounts.evolutions = 1;
    input.references.census.evolutions = 1;
    input.references.moves[0]!.names = names;
    input.references.abilities[0]!.names = names;
    input.references.abilities[0]!.effects = [
      { languageId: 9, effect: "Current ability effect.", shortEffect: "Current effect." },
    ];
    input.references.abilities[0]!.flavorTexts = [
      { languageId: 9, versionGroupId: 15, text: "Ability flavor text." },
    ];
    const manifest = await publishSnapshot(outDir, input, provenance);
    const pokemonText = await readFile(join(outDir, manifest.files.pokemonReferences.path), "utf8");
    const searchText = await readFile(
      join(outDir, manifest.files.searchReferences.en.path),
      "utf8",
    );
    const pokemon: PokemonReferences = JSON.parse(pokemonText);
    const search: SearchReferences = JSON.parse(searchText);
    expect(pokemon.abilities[0]).toEqual({ id: 9, identifier: "static", names });
    const ability = manifest.files.abilityDescriptions["9"]!;
    const description = await readFile(join(outDir, ability.path), "utf8");
    expect(JSON.parse(description)).toEqual({
      id: 9,
      flavorTexts: input.references.abilities[0]!.flavorTexts,
      effects: input.references.abilities[0]!.effects,
    });
    for (const language of ["en", "fr", "ja"] as const) {
      const file = manifest.files.searchReferences[language];
      const localized: SearchReferences = JSON.parse(
        await readFile(join(outDir, file.path), "utf8"),
      );
      const expected =
        language === "en" ? [names[0]] : [names[0], names[language === "fr" ? 1 : 2]];
      for (const entries of [localized.moves, localized.items, localized.abilities]) {
        expect(entries[0]!.names).toEqual(expected);
      }
    }
    for (const move of pokemon.moves) {
      expect(move).not.toHaveProperty("effects");
      expect(move).not.toHaveProperty("flavorTexts");
    }
    expect(pokemon.items).toEqual([{ id: 83, identifier: "thunder-stone", names }]);
    for (const resources of [search.moves, search.abilities, search.items]) {
      for (const resource of resources) {
        expect(resource).not.toHaveProperty("effects");
        expect(resource).not.toHaveProperty("flavorTexts");
      }
    }
    for (const [asset, text] of [
      [manifest.files.pokemonReferences, pokemonText],
      [manifest.files.searchReferences.en, searchText],
      [ability, description],
    ] as const) {
      expect(digest(text)).toBe(asset.sha256);
      expect(Buffer.byteLength(text, "utf8")).toBe(asset.bytes);
      expect(asset.path.startsWith(`revisions/${manifest.datasetRevision}/`)).toBe(true);
    }
    for (const language of ["en", "fr", "ja"] as const) {
      for (const game of getMainSeriesGames(input.references)) {
        for (const record of input.species) {
          const forms = [
            undefined,
            ...record.varieties.flatMap((variety) => variety.forms.map((form) => form.identifier)),
          ];
          for (const form of forms) {
            const context = { language, version: game.version.identifier, form };
            expect(resolvePokemon(record, pokemon, context)).toEqual(
              resolvePokemon(record, input.references, context),
            );
          }
        }
      }
    }
  });

  it("keeps machines in full references and splits encounters by exact game, not slot group", async () => {
    const outDir = await outputDirectory();
    const input = fixture();
    input.references.items = [
      { id: 1131, identifier: "tr01", names: [], effects: [], flavorTexts: [] },
    ];
    input.references.sourceCounts.items = 1;
    input.references.machines = [
      { id: 1, versionGroupId: 25, number: 1001, itemId: 1131, moveId: 85 },
    ];
    input.references.sourceCounts.machines = 1;
    const variety = input.species[0]!.varieties[0]!;
    variety.encounters = [
      {
        id: 1,
        versionId: 1,
        minLevel: 3,
        maxLevel: 5,
        location: { id: 1, identifier: "viridian-forest", names: [], regionId: 1 },
        area: { id: 1, identifier: "", names: [] },
        method: { id: 1, identifier: "walk", names: [] },
        slot: { id: 1, versionGroupId: 1, slot: 1, rarity: 5 },
        conditions: [],
        sourceCounts: { conditions: 0 },
      },
    ];
    variety.encounters.push({ ...variety.encounters[0]!, id: 2, versionId: 3 });
    variety.sourceCounts.encounters = 2;
    for (const versionId of [1, 3]) {
      input.references.encounterCoverage.find((row) => row.versionId === versionId)!.rows = 1;
    }
    const manifest = await publishSnapshot(outDir, input, provenance);
    expect(manifest.schemaVersion).toBe(4);
    const compact: PokemonReferences = JSON.parse(
      await readFile(join(outDir, manifest.files.pokemonReferences.path), "utf8"),
    );
    expect(compact).not.toHaveProperty("machines");
    expect(compact.items).toEqual([]);
    const search = JSON.parse(
      await readFile(join(outDir, manifest.files.searchReferences.en.path), "utf8"),
    );
    expect(search.items).toEqual([{ id: 1131, identifier: "tr01", names: [] }]);
    expect(compact.moves[0]).toMatchObject({
      damageClassId: 2,
      power: 40,
      accuracy: 100,
      pp: 30,
      priority: 1,
    });
    expect(compact.encounterCoverage).toEqual(input.references.encounterCoverage);
    expect(compact.eggGroups).toEqual(input.references.eggGroups);
    expect(compact.pokedexes).toEqual(input.references.pokedexes);
    expect(compact.regions).toEqual(input.references.regions);
    const full = JSON.parse(await readFile(join(outDir, manifest.files.references.path), "utf8"));
    expect(full.machines).toEqual(input.references.machines);
    expect(full.pokedexes[2]).toEqual({
      id: 31,
      identifier: "paldea",
      names: [
        { languageId: 9, name: "Paldea" },
        { languageId: 5, name: "Paldea (FR)" },
      ],
      isMainSeries: true,
      regionId: 10,
      versionGroupIds: [25],
    });
    expect(compact).not.toHaveProperty("encounters");
    expect(compact.moves[0]).not.toHaveProperty("meta");
    const record = JSON.parse(
      await readFile(join(outDir, manifest.files.pokemon["25"]!.path), "utf8"),
    );
    expect(record.varieties[0].encounters).toEqual(variety.encounters);
    const details = JSON.parse(
      await readFile(join(outDir, manifest.files.details["25"]!.path), "utf8"),
    );
    expect(details.varieties[0]).not.toHaveProperty("encounters");
    expect(details.varieties[0].encounterCounts).toEqual({ 1: 1, 3: 1 });
    const files = manifest.files.encounters["25"]!;
    expect(Object.keys(files)).toEqual(["1", "3"]);
    for (const row of variety.encounters) {
      const file = files[row.versionId]!;
      const body = await readFile(join(outDir, file.path), "utf8");
      expect(digest(body)).toBe(file.sha256);
      expect(JSON.parse(body)).toEqual({ pokemonId: 25, versionId: row.versionId, rows: [row] });
    }
    expect(record.varieties[0].cries).toEqual(variety.cries);
    expect(record.eggGroupIds).toEqual([5, 6]);
    expect(record.pokedexNumbers).toEqual(input.species[0]!.pokedexNumbers);
    const before = await readFile(join(outDir, "manifest.json"), "utf8");
    Reflect.deleteProperty(input.references.moves[0]!, "meta");
    await expect(publishSnapshot(outDir, input, provenance)).rejects.toThrow("move.meta");
    expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
  });

  it("migrates a published legacy snapshot offline, preserves provenance and retains the old revision", async () => {
    const outDir = await outputDirectory();
    const legacy = await publishLegacySnapshot(outDir);
    const previousReferences = await readFile(join(outDir, legacy.files.references.path), "utf8");
    const previousPokemon = await readFile(join(outDir, legacy.files.pokemon["25"]!.path), "utf8");
    const manifest = await republishSnapshot(outDir);
    expect(manifest.datasetRevision).not.toBe(legacy.datasetRevision);
    expect(manifest.source).toEqual(legacy.source);
    expect(manifest.schemaVersion).toBe(4);
    expect(manifest.counts).toEqual(legacy.counts);
    expect(await readFile(join(outDir, manifest.files.references.path), "utf8")).toBe(
      previousReferences,
    );
    expect(await readFile(join(outDir, manifest.files.pokemon["25"]!.path), "utf8")).toBe(
      previousPokemon,
    );
    expect(await readFile(join(outDir, legacy.files.references.path), "utf8")).toBe(
      previousReferences,
    );
    expect(await readFile(join(outDir, legacy.files.pokemon["25"]!.path), "utf8")).toBe(
      previousPokemon,
    );
    await expect(
      access(join(outDir, manifest.files.pokemonReferences.path)),
    ).resolves.toBeUndefined();
    await expect(
      access(join(outDir, manifest.files.searchReferences.ja.path)),
    ).resolves.toBeUndefined();
    const stateDir = join(outDir, "absent-ingestion-state");
    expect(await main(["republish", "--out-dir", outDir, "--state-dir", stateDir])).toBe(0);
    await expect(access(stateDir)).rejects.toMatchObject({ code: "ENOENT" });
    expect(JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8"))).toEqual(manifest);
  });

  it.each(["references", "pokemon"] as const)(
    "keeps the legacy publication when its %s source asset is corrupt",
    async (kind) => {
      const outDir = await outputDirectory();
      const legacy = await publishLegacySnapshot(outDir);
      const before = await readFile(join(outDir, "manifest.json"), "utf8");
      const asset = kind === "references" ? legacy.files.references : legacy.files.pokemon["25"]!;
      await writeFile(join(outDir, asset.path), "corrupt");
      await expect(republishSnapshot(outDir)).rejects.toThrow("Published asset is corrupt");
      expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
    },
  );

  it("rejects unsupported source schemas and unpinned source assets without replacing the manifest", async () => {
    const outDir = await outputDirectory();
    const legacy = await publishLegacySnapshot(outDir);
    // Schema-2 publications lack egg groups, dex numbers, cries and regions.
    legacy.schemaVersion = 2;
    await writeJson(join(outDir, "manifest.json"), legacy);
    let before = await readFile(join(outDir, "manifest.json"), "utf8");
    await expect(republishSnapshot(outDir)).rejects.toThrow("Unsupported published schema version");
    expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
    legacy.schemaVersion = 3;
    legacy.files.references.path = "revisions/other/references.json";
    await writeJson(join(outDir, "manifest.json"), legacy);
    before = await readFile(join(outDir, "manifest.json"), "utf8");
    await expect(republishSnapshot(outDir)).rejects.toThrow("Invalid published asset path");
    expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
  });

  it("keeps semantic identity stable across honest retrieval timestamp changes", async () => {
    const outDir = await outputDirectory();
    const first = await publishSnapshot(outDir, fixture(), provenance);
    const second = await publishSnapshot(outDir, fixture(), {
      ...provenance,
      refreshId: "later",
      retrievalStartedAt: "2026-10-08T00:00:00.000Z",
      retrievalCompletedAt: "2026-10-08T01:00:00.000Z",
    });
    expect(second.datasetRevision).toBe(first.datasetRevision);
    expect(second.source.retrievalStartedAt).toBe("2026-10-08T00:00:00.000Z");
  });

  it("does not replace the last-good manifest for incomplete or invalid data", async () => {
    const outDir = await outputDirectory();
    await publishSnapshot(outDir, fixture(), provenance);
    const before = await readFile(join(outDir, "manifest.json"), "utf8");
    const truncated = fixture();
    truncated.species[0]!.varieties[0]!.learnsets.pop();
    await expect(publishSnapshot(outDir, truncated, provenance)).rejects.toThrow();
    const invalid = fixture();
    invalid.species[0]!.varieties[0]!.types[0]!.typeId = 999;
    await expect(publishSnapshot(outDir, invalid, provenance)).rejects.toThrow();
    expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
  });

  it("does not replace the last-good manifest when an immutable asset is corrupt", async () => {
    const outDir = await outputDirectory();
    const first = await publishSnapshot(outDir, fixture(), provenance);
    const before = await readFile(join(outDir, "manifest.json"), "utf8");
    await writeFile(join(outDir, first.files.references.path), "corrupt");
    await expect(
      publishSnapshot(outDir, fixture(), { ...provenance, refreshId: "again" }),
    ).rejects.toThrow("corrupt");
    expect(await readFile(join(outDir, "manifest.json"), "utf8")).toBe(before);
  });

  it("rejects overlapping writers and releases the lock after failure", async () => {
    const outDir = await outputDirectory();
    await withWriterLock(outDir, async () => {
      await expect(withWriterLock(outDir, async () => undefined)).rejects.toThrow();
    });
    await expect(
      withWriterLock(outDir, async () => {
        throw new Error("interrupted");
      }),
    ).rejects.toThrow("interrupted");
    expect(await withWriterLock(outDir, async () => "resumed")).toBe("resumed");
  });
});
