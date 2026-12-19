import { join } from "node:path";
import type {
  ReferenceData,
  SpeciesRecord,
} from "../../../../../packages/pokemon-data/src/index.ts";
import { buildBreedingIndex, type BreedingIndex } from "./breeding.ts";
import { createCatalogueIndex, type CatalogueIndex } from "./catalogue.ts";
import { createEvolutionIndex, type EvolutionIndex } from "./item-evolutions.ts";
import { indexSpeciesEncounters, sortLocationRows, type IndexedLocation } from "./locations.ts";
import { createSnapshotCache, DATA_DIR, forEachSpecies, readDataJson } from "./snapshot.ts";

type PokemonSummary = Pick<
  SpeciesRecord,
  | "id"
  | "identifier"
  | "names"
  | "generationId"
  | "genera"
  | "evolutionChainId"
  | "isLegendary"
  | "isMythical"
> & { artwork: string | null };

interface ServerIndexes extends CatalogueIndex {
  references: ReferenceData;
  breeding: BreedingIndex;
  evolutions: EvolutionIndex;
  locations: Map<number, IndexedLocation>;
  pokemon: PokemonSummary[];
  positions: Map<number, number>;
}

/** Fan each parsed record out synchronously, retaining only projected fields. */
export async function buildIndexes(
  revision: string,
  references: ReferenceData,
  visitSpecies: (visit: (record: SpeciesRecord) => void) => Promise<void>,
): Promise<ServerIndexes> {
  const catalogue = createCatalogueIndex(references);
  const evolutions = createEvolutionIndex(references);
  const locations = new Map<number, IndexedLocation>();
  const pokemon: PokemonSummary[] = [];
  const breeding = await buildBreedingIndex(revision, references, (visitBreeding) =>
    visitSpecies((record) => {
      catalogue.visit(record);
      evolutions.visit(record);
      visitBreeding(record);
      indexSpeciesEncounters(locations, record);

      // Match the default entries of the published search index for previous/next navigation.
      const variety = record.varieties.find((row) => row.isDefault)!;
      if (variety.forms.length && !variety.forms.some((form) => form.isDefault)) return;
      pokemon.push({
        id: record.id,
        identifier: record.identifier,
        names: record.names,
        generationId: record.generationId,
        genera: record.genera,
        evolutionChainId: record.evolutionChainId,
        isLegendary: record.isLegendary,
        isMythical: record.isMythical,
        artwork: variety.media.artwork,
      });
    }),
  );
  for (const entry of locations.values()) sortLocationRows(entry);
  pokemon.sort((a, b) => a.id - b.id);
  const positions = new Map(pokemon.map(({ id }, position) => [id, position]));
  return {
    ...catalogue.finish(),
    references,
    breeding,
    evolutions: evolutions.finish(),
    locations,
    pokemon,
    positions,
  };
}

/** Entry generators and reference-only routes need not initiate the species scan. */
export function createDatasetCache(dataDir = DATA_DIR) {
  return createSnapshotCache(
    async (manifest) => {
      const references = await readDataJson<ReferenceData>(manifest.files.references.path, dataDir);
      let pending: Promise<ServerIndexes> | undefined;
      function indexes() {
        pending ??= buildIndexes(manifest.datasetRevision, references, (visit) =>
          forEachSpecies(manifest, visit, undefined, dataDir),
        ).catch((error) => {
          pending = undefined;
          throw error;
        });
        return pending;
      }
      return { manifest, references, indexes };
    },
    join(dataDir, "manifest.json"),
  );
}

export const getDataset = createDatasetCache();

export async function getIndexes() {
  return (await getDataset()).indexes();
}
