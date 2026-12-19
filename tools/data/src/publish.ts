import { access, constants, copyFile, cp, mkdir, readFile, rename, rm } from "node:fs/promises";
import { join, posix } from "node:path";
import { randomUUID } from "node:crypto";
import type {
  AbilityDescriptions,
  Asset,
  DatasetManifest,
  Encounter,
  EvolutionChainProjection,
  NamedResource,
  PokemonReferences,
  Provenance,
  ReferenceData,
  SearchReferences,
  SpeciesDetails,
  SpeciesRecord,
  SnapshotInput,
} from "../../../packages/pokemon-data/src/index.ts";
import {
  buildSearchIndex,
  datasetFiles,
  getMainSeriesGames,
  revisionPath,
  validateSnapshot,
} from "../../../packages/pokemon-data/src/index.ts";
import { nameLanguages } from "../../../packages/pokemon-data/src/localization.ts";
import {
  OUTPUT_VERSION,
  SOURCE_VERSION,
  atomicWrite,
  canonicalJson,
  readJson,
  digest,
  isFileError,
  withWriterLock,
  writeJson,
} from "./state.ts";

/** Rebuild derived assets from a last-good publication without ingestion state or requests. */
export async function republishSnapshot(outDir: string): Promise<DatasetManifest> {
  return withWriterLock(outDir, async () => {
    const manifest = await readJson<DatasetManifest>(join(outDir, "manifest.json"));
    if (!manifest) throw new Error("No published manifest to republish");
    if (manifest.schemaVersion !== SOURCE_VERSION && manifest.schemaVersion !== OUTPUT_VERSION)
      throw new Error(`Unsupported published schema version: ${manifest.schemaVersion}`);
    const revisionPrefix = revisionPath(manifest.datasetRevision, "");
    async function readAsset<T>(asset: Asset): Promise<T> {
      if (
        !asset.path.startsWith(revisionPrefix) ||
        asset.path !== posix.normalize(asset.path) ||
        asset.path.includes("\\")
      )
        throw new Error(`Invalid published asset path: ${asset.path}`);
      const text = await readFile(join(outDir, asset.path), "utf8");
      if (Buffer.byteLength(text, "utf8") !== asset.bytes || digest(text) !== asset.sha256)
        throw new Error(`Published asset is corrupt: ${asset.path}`);
      return JSON.parse(text) as T;
    }
    const references = await readAsset<ReferenceData>(manifest.files.references);
    const species = await Promise.all(
      Object.entries(manifest.files.pokemon).map(async ([id, asset]) => {
        const record = await readAsset<SpeciesRecord>(asset);
        if (String(record.id) !== id)
          throw new Error(`Published species ID does not match manifest key: ${id}`);
        return record;
      }),
    );
    return publishRevision(outDir, { references, species }, manifest.source);
  });
}

// Immutable data files are installed first, then one atomic root manifest rename
// commits the snapshot. Previously published revisions are deliberately retained.
export async function publishSnapshot(
  outDir: string,
  input: SnapshotInput,
  provenance: Provenance,
): Promise<DatasetManifest> {
  return withWriterLock(outDir, () => publishRevision(outDir, input, provenance));
}

async function publishRevision(
  outDir: string,
  input: SnapshotInput,
  provenance: Provenance,
): Promise<DatasetManifest> {
  validateSnapshot(input);
  if (!input.references.versions.some((version) => version.identifier === "scarlet"))
    throw new Error("Cannot publish without the Scarlet default game");
  for (const field of ["retrievalStartedAt", "retrievalCompletedAt"] as const) {
    if (!Number.isFinite(Date.parse(provenance[field])))
      throw new Error(`Invalid source provenance: ${field}`);
  }
  if (provenance.retrievalCompletedAt < provenance.retrievalStartedAt)
    throw new Error("Reversed retrieval interval");
  const staging = join(outDir, `.pending-${randomUUID()}`);
  const assets: Record<string, { sha256: string; bytes: number }> = {};
  await mkdir(staging, { recursive: true });
  async function emit(path: string, value: unknown): Promise<void> {
    const text = `${canonicalJson(value)}\n`;
    await atomicWrite(join(staging, path), text);
    assets[path] = { sha256: digest(text), bytes: Buffer.byteLength(text, "utf8") };
  }
  try {
    await emit(datasetFiles.references, input.references);
    const evolutionItems = new Set<number>();
    for (const record of input.species)
      for (const { conditions } of record.evolutions)
        for (const key of ["evolution_item_id", "held_item_id", "item_id", "trigger_item_id"]) {
          const id = conditions[key];
          if (typeof id === "number") evolutionItems.add(id);
        }

    const { machines: _machines, ...shared } = input.references;
    const pokemonReferences: PokemonReferences = {
      ...shared,
      abilities: input.references.abilities.map(({ id, identifier, names }) => ({
        id,
        identifier,
        names,
      })),
      moves: input.references.moves.map(
        ({ id, identifier, names, typeId, damageClassId, power, accuracy, pp, priority }) => ({
          id,
          identifier,
          names,
          typeId,
          damageClassId,
          power,
          accuracy,
          pp,
          priority,
        }),
      ),
      items: input.references.items
        .filter(({ id }) => evolutionItems.has(id))
        .map(({ id, identifier, names }) => ({ id, identifier, names })),
    };
    await emit(datasetFiles.pokemonReferences, pokemonReferences);
    for (const { id, flavorTexts, effects } of input.references.abilities) {
      await emit(datasetFiles.abilityDescriptions(id), {
        id,
        flavorTexts,
        effects,
      } satisfies AbilityDescriptions);
    }
    await emit(datasetFiles.games, getMainSeriesGames(input.references));
    for (const language of ["en", "fr", "ja"] as const) {
      const languages = nameLanguages[language];
      const identity = ({ id, identifier, names }: NamedResource) => ({
        id,
        identifier,
        names: names.filter(({ languageId }) => languages.includes(languageId)),
      });
      const searchReferences: SearchReferences = {
        moves: pokemonReferences.moves.map((move) => ({ ...identity(move), typeId: move.typeId })),
        abilities: pokemonReferences.abilities.map(identity),
        items: input.references.items.map(identity),
      };
      await emit(datasetFiles.searchReferences(language), searchReferences);
      await emit(datasetFiles.search(language), buildSearchIndex(input, language));
    }
    // Stable source ordering is not part of semantic identity.
    const evolutionChains = new Map<number, EvolutionChainProjection>();
    const encounterVersions = new Map<number, number[]>();
    const orderedSpecies = [...input.species].sort((a, b) => a.id - b.id);
    for (const record of orderedSpecies) {
      await emit(datasetFiles.species(record.id), record);
      // Retain full records for offline republishing and location indexes. Browsers
      // need only the selected variety's exact version, and often no rows at all.
      const varieties: SpeciesDetails["varieties"] = [];
      for (const { encounters, ...variety } of record.varieties) {
        const byVersion = new Map<number, Encounter[]>();
        for (const row of encounters) {
          const rows = byVersion.get(row.versionId);
          if (rows) rows.push(row);
          else byVersion.set(row.versionId, [row]);
        }
        const encounterCounts: Record<number, number> = {};
        for (const [versionId, rows] of byVersion) {
          encounterCounts[versionId] = rows.length;
          await emit(datasetFiles.encounters(variety.id, versionId), {
            pokemonId: variety.id,
            versionId,
            rows,
          });
        }
        if (byVersion.size) encounterVersions.set(variety.id, [...byVersion.keys()]);
        varieties.push({ ...variety, encounterCounts });
      }
      await emit(datasetFiles.details(record.id), {
        ...record,
        varieties,
      } satisfies SpeciesDetails);
      if (record.evolutionChainId === null) continue;
      let chain = evolutionChains.get(record.evolutionChainId);
      if (!chain) {
        chain = { chainId: record.evolutionChainId, applicability: "unresolved", nodes: [] };
        evolutionChains.set(record.evolutionChainId, chain);
      }
      chain.nodes.push({
        speciesId: record.id,
        identifier: record.identifier,
        names: record.names,
        generationId: record.generationId,
        evolvesFromSpeciesId: record.evolvesFromSpeciesId,
        methods: record.evolutions,
      });
    }
    for (const chain of evolutionChains.values())
      await emit(datasetFiles.evolution(chain.chainId), chain);
    const datasetRevision = digest(canonicalJson({ schemaVersion: OUTPUT_VERSION, files: assets }));
    const revisionDir = join(outDir, "revisions", datasetRevision);
    await mkdir(join(outDir, "revisions"), { recursive: true });
    try {
      await rename(staging, revisionDir);
    } catch (error) {
      if (
        !isFileError(error, "EEXIST") &&
        !isFileError(error, "ENOTEMPTY") &&
        !isFileError(error, "EPERM")
      )
        throw error;
      // Windows also reports EPERM when a scanner/indexer holds a staged file and the
      // target does not exist yet; install by copying instead of assuming it exists.
      const exists = await access(revisionDir).then(
        () => true,
        () => false,
      );
      if (!exists)
        await cp(staging, revisionDir, { recursive: true, errorOnExist: true, force: false });
      // Existing or copied revision: verify; never overwrite immutable data.
      for (const [path, expected] of Object.entries(assets)) {
        const target = join(revisionDir, path);
        // CI may have restored only the source archive for this exact revision.
        const contents = await readFile(target).catch(async (failure: unknown) => {
          if (!isFileError(failure, "ENOENT")) throw failure;
          await mkdir(join(target, ".."), { recursive: true });
          await copyFile(join(staging, path), target, constants.COPYFILE_EXCL);
          return readFile(target);
        });
        if (
          contents.length !== expected.bytes ||
          digest(contents.toString("utf8")) !== expected.sha256
        )
          throw new Error(`Existing immutable asset is corrupt: ${path}`);
      }
    }
    function asset(path: string): Asset {
      const metadata = assets[path];
      if (!metadata) throw new Error(`Missing generated asset ${path}`);
      return { path: revisionPath(datasetRevision, path), ...metadata };
    }
    const manifest: DatasetManifest = {
      schemaVersion: OUTPUT_VERSION,
      datasetRevision,
      source: provenance,
      languages: ["en", "fr", "ja"],
      defaultVersion: "scarlet",
      counts: {
        species: input.species.length,
        pokemon: input.species.reduce((sum, row) => sum + row.varieties.length, 0),
        forms: input.species.reduce(
          (sum, row) =>
            sum + row.varieties.reduce((count, variety) => count + variety.forms.length, 0),
          0,
        ),
        learnsets: input.species.reduce(
          (sum, row) =>
            sum + row.varieties.reduce((count, variety) => count + variety.learnsets.length, 0),
          0,
        ),
      },
      files: {
        references: asset(datasetFiles.references),
        pokemonReferences: asset(datasetFiles.pokemonReferences),
        abilityDescriptions: Object.fromEntries(
          input.references.abilities.map(({ id }) => [
            id,
            asset(datasetFiles.abilityDescriptions(id)),
          ]),
        ),
        searchReferences: {
          en: asset(datasetFiles.searchReferences("en")),
          fr: asset(datasetFiles.searchReferences("fr")),
          ja: asset(datasetFiles.searchReferences("ja")),
        },
        details: Object.fromEntries(
          orderedSpecies.map(({ id }) => [id, asset(datasetFiles.details(id))]),
        ),
        encounters: Object.fromEntries(
          [...encounterVersions].map(([pokemonId, versions]) => [
            pokemonId,
            Object.fromEntries(
              versions.map((versionId) => [
                versionId,
                asset(datasetFiles.encounters(pokemonId, versionId)),
              ]),
            ),
          ]),
        ),
        games: asset(datasetFiles.games),
        search: {
          en: asset(datasetFiles.search("en")),
          fr: asset(datasetFiles.search("fr")),
          ja: asset(datasetFiles.search("ja")),
        },
        pokemon: Object.fromEntries(
          input.species.map((record) => [
            String(record.id),
            asset(datasetFiles.species(record.id)),
          ]),
        ),
        evolution: Object.fromEntries(
          [...evolutionChains.keys()].map((chainId) => [
            String(chainId),
            asset(datasetFiles.evolution(chainId)),
          ]),
        ),
      },
    };
    await writeJson(join(outDir, "manifest.json"), manifest);
    return manifest;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
