import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { fixture } from "../../../../../packages/pokemon-data/tests/fixtures.ts";
import { projectBreeding } from "./breeding.ts";
import { projectRelatedPokemon } from "./catalogue.ts";
import { buildIndexes, createDatasetCache } from "./indexes.ts";
import { projectItemEvolutions } from "./item-evolutions.ts";
import { projectLocationPage } from "./locations.ts";
import { createSnapshotCache, forEachBounded, readDataJson } from "./snapshot.ts";

let directory: string;
let manifestPath: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "pokemouille-snapshot-"));
  manifestPath = join(directory, "manifest.json");
  await writeFile(manifestPath, JSON.stringify({ datasetRevision: "revision-one" }));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("createSnapshotCache", () => {
  it("shares one manifest check and in-flight build, then reuses the completed revision", async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let builds = 0;
    const get = createSnapshotCache(async (manifest) => {
      builds++;
      started.resolve();
      await release.promise;
      return { revision: manifest.datasetRevision };
    }, manifestPath);
    const first = get();
    const second = get();
    expect(second).toBe(first);
    await started.promise;
    expect(builds).toBe(1);
    release.resolve();
    const result = await first;
    expect(await second).toBe(result);
    expect(await get()).toBe(result);
    expect(builds).toBe(1);
  });

  it("refreshes the manifest stamp without rebuilding when identical contents are touched", async () => {
    let builds = 0;
    const get = createSnapshotCache(
      async (manifest) => ({ revision: manifest.datasetRevision, build: ++builds }),
      manifestPath,
    );
    const first = await get();
    const later = new Date(Date.now() + 2000);
    await utimes(manifestPath, later, later);
    expect(await get()).toBe(first);
    expect(builds).toBe(1);
  });

  it("replaces the cached revision and detects changed manifest contents even under the same revision ID", async () => {
    let builds = 0;
    const get = createSnapshotCache(
      async (manifest) => ({ revision: manifest.datasetRevision, build: ++builds }),
      manifestPath,
    );
    const first = await get();
    await writeFile(manifestPath, JSON.stringify({ datasetRevision: "revision-two-longer" }));
    expect(await get()).toEqual({ revision: "revision-two-longer", build: 2 });
    await writeFile(
      manifestPath,
      JSON.stringify({ datasetRevision: "revision-two-longer", changed: true }),
    );
    expect(await get()).toEqual({ revision: "revision-two-longer", build: 3 });
    expect(first).toEqual({ revision: "revision-one", build: 1 });
  });

  it("evicts failed builds so concurrent failures share one attempt and a later call can retry", async () => {
    let builds = 0;
    const get = createSnapshotCache(async () => {
      if (++builds === 1) throw new Error("projection failed");
      return "retried";
    }, manifestPath);
    const first = get();
    const second = get();
    expect(first).toBe(second);
    await expect(first).rejects.toThrow("projection failed");
    await expect(second).rejects.toThrow("projection failed");
    expect(await get()).toBe("retried");
    expect(builds).toBe(2);
  });

  it("does not retain failed manifest reads or parsing attempts", async () => {
    let builds = 0;
    const get = createSnapshotCache(async () => ++builds, manifestPath);
    await rm(manifestPath);
    await expect(get()).rejects.toThrow();
    await writeFile(manifestPath, "not json");
    await expect(get()).rejects.toThrow();
    await writeFile(manifestPath, JSON.stringify({ datasetRevision: "recovered" }));
    expect(await get()).toBe(1);
  });
});

describe("shared server indexes", () => {
  it("uses one out-of-order pass for relationships, locations, navigation and evolution forms", async () => {
    const { references, species } = fixture();
    references.learnMethods.push({ id: 2, identifier: "egg", names: [] });
    references.items.push({ id: 83, identifier: "stone", names: [], effects: [], flavorTexts: [] });
    const parent = species[0]!;
    const child = structuredClone(parent);
    child.id = 26;
    child.identifier = "raichu";
    child.names = [{ languageId: 9, name: "Raichu" }];
    child.evolvesFromSpeciesId = parent.id;
    child.evolutions = [
      {
        id: 1,
        evolvedSpeciesId: 26,
        triggerId: 1,
        versionGroupId: 25,
        isDefault: true,
        conditions: { evolution_item_id: 83, required_pokemon_form_id: 25 },
      },
      {
        id: 2,
        evolvedSpeciesId: 26,
        triggerId: 1,
        versionGroupId: 17,
        isDefault: false,
        conditions: { evolved_pokemon_form_id: 26 },
      },
    ];
    const recipient = parent.varieties[0]!;
    const donor = child.varieties[0]!;
    donor.id = 26;
    donor.identifier = "raichu";
    donor.forms[0]!.id = 26;
    donor.forms[0]!.identifier = "raichu";
    const move = { ...recipient.learnsets[0]!, versionGroupId: 25 };
    donor.learnsets = [move];
    recipient.learnsets = [{ ...move, learnMethodId: 2, level: 0 }];
    for (const variety of [recipient, donor]) {
      variety.encounters = [
        {
          id: variety.id,
          versionId: 1,
          location: { id: 1, identifier: "forest", regionId: 1, names: [] },
          area: { id: 1, identifier: "forest-area", names: [] },
          method: { id: 1, identifier: "walk", names: [] },
          minLevel: 3,
          maxLevel: 5,
          slot: { id: 1, versionGroupId: 1, slot: 1, rarity: 20 },
          conditions: [],
          sourceCounts: { conditions: 0 },
        },
      ];
    }

    let passes = 0;
    const index = await buildIndexes("one", references, async (visit) => {
      passes++;
      visit(child);
      visit(parent);
    });
    expect(passes).toBe(1);
    expect(index.catalogue.ja.species.map((row) => row.id)).toEqual([25, 26]);
    expect(index.pokemon[index.positions.get(26)! - 1]?.id).toBe(25);
    expect(index.typeMembers.en.map((row) => row.pokemonId)).toEqual([25, 26]);
    expect(projectRelatedPokemon(index, "move", 98, "en").pokemon).toMatchObject([
      { pokemonId: 25, learnsets: [{ versionGroupId: 25, learnMethodId: 2, level: 0 }] },
      { pokemonId: 26, learnsets: [{ versionGroupId: 25, learnMethodId: 1, level: 16 }] },
    ]);
    expect(projectRelatedPokemon(index, "ability", 31, "en").pokemon).toMatchObject([
      { pokemonId: 25, hiddenAbilityGenerations: [5, 6, 7, 8, 9] },
      { pokemonId: 26, hiddenAbilityGenerations: [5, 6, 7, 8, 9] },
    ]);
    expect(projectBreeding(index.breeding, 25)?.moves).toEqual([
      {
        versionGroupId: 25,
        moveId: 98,
        recipientPokemonIds: [25],
        sources: [
          { pokemonId: 25, direct: false },
          { pokemonId: 26, direct: true },
        ],
      },
    ]);
    const page = projectLocationPage(index.locations.get(1)!, references.regions, [], "en");
    expect(page.rows.map((row) => row.pokemonId)).toEqual([25, 26]);
    const item = projectItemEvolutions(index.evolutions, 83, "ja");
    expect(item.chains[0]?.chain.nodes.map((node) => node.speciesId)).toEqual([25, 26]);
    expect(item.chains[0]?.forms[25]?.name.text).toBe("ピカチュウ");
    expect(item.chains[0]?.forms[26]).toBeUndefined();
    expect(index.evolutions.chainForms.get(10)?.en[26]?.identifier).toBe("raichu");
  });

  it("shares references and the lazy scan, and retries a failed species read without stale data", async () => {
    const { references, species } = fixture();
    references.learnMethods.push({ id: 2, identifier: "egg", names: [] });
    const manifest = {
      datasetRevision: "one",
      files: { references: { path: "refs.json" }, pokemon: { 25: { path: "25.json" } } },
    };
    await writeFile(manifestPath, JSON.stringify(manifest));
    const refsPath = join(directory, "refs.json");
    await writeFile(refsPath, JSON.stringify(references));
    const get = createDatasetCache(directory);
    const dataset = await get();
    await rm(refsPath);
    await expect(dataset.indexes()).rejects.toMatchObject({ code: "ENOENT" });
    const speciesPath = join(directory, "25.json");
    await writeFile(speciesPath, JSON.stringify(species[0]));
    const [first, second] = await Promise.all([dataset.indexes(), dataset.indexes()]);
    expect(first).toBe(second);
    await rm(speciesPath);
    expect(await (await get()).indexes()).toBe(first);

    await writeFile(refsPath, JSON.stringify(references));
    await writeFile(speciesPath, JSON.stringify({ ...species[0], isMythical: true }));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, datasetRevision: "second" }));
    const replacement = await (await get()).indexes();
    expect(replacement.catalogue.en.species[0]?.classification).toBe("mythical");
    expect(first.catalogue.en.species[0]?.classification).toBe("ordinary");
  });
});

describe("bounded snapshot iteration", () => {
  it("visits every item exactly once while retaining only the configured number of active tasks", async () => {
    const firstWave = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const visited: number[] = [];
    let active = 0;
    let maximum = 0;
    const done = forEachBounded([1, 2, 3, 4, 5, 6, 7], async (item) => {
      visited.push(item);
      active++;
      maximum = Math.max(maximum, active);
      if (active === 4) firstWave.resolve();
      await release.promise;
      active--;
    });
    await firstWave.promise;
    expect(visited).toEqual([1, 2, 3, 4]);
    release.resolve();
    await done;
    expect(visited).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(maximum).toBe(4);
    expect(active).toBe(0);
  });

  it("handles empty inputs, custom concurrency and visitor failures", async () => {
    let visits = 0;
    await forEachBounded([], async () => {
      visits++;
    });
    expect(visits).toBe(0);
    const order: number[] = [];
    await forEachBounded(
      [1, 2, 3],
      async (item) => {
        order.push(item);
      },
      1,
    );
    expect(order).toEqual([1, 2, 3]);
    await expect(
      forEachBounded([1], async () => {
        throw new Error("read failed");
      }),
    ).rejects.toThrow("read failed");
  });

  it("reads JSON using manifest-relative paths in the selected data directory", async () => {
    await writeFile(join(directory, "asset.json"), JSON.stringify({ id: 25 }));
    expect(await readDataJson<{ id: number }>("asset.json", directory)).toEqual({ id: 25 });
  });
});
