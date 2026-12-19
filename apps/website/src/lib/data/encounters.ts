import type {
  Encounter,
  PokemonDetailVariety,
  PokemonReferences,
  ResolvedPokemon,
} from "../../../../../packages/pokemon-data/src/index.ts";

type EncounterSelection =
  | { status: "rows"; pokemonId: number; versionId: number; expectedCount: number }
  | {
      status:
        | "not-introduced"
        | "unknown"
        | "variety-unknown"
        | "coverage-unknown"
        | "game-empty"
        | "variety-empty";
    };

interface EncounterGroup {
  location: Encounter["location"];
  area: Encounter["area"];
  method: Encounter["method"];
  /** Each source slot remains independent, including every condition and level range. */
  rows: Encounter[];
}

interface EncounterPlace {
  location: Encounter["location"];
  groups: EncounterGroup[];
  count: number;
}

/** Decide whether the selected variety and exact game have a shard to load. */
export function resolveEncounters({
  varieties,
  pokemon,
  version,
  references,
}: {
  varieties: readonly Pick<PokemonDetailVariety, "id" | "encounterCounts">[];
  pokemon: Pick<ResolvedPokemon, "pokemonId" | "status">;
  version: string;
  references: Pick<PokemonReferences, "versions" | "encounterCoverage">;
}): EncounterSelection {
  if (pokemon.status !== "available") return { status: pokemon.status };
  const variety = varieties.find((entry) => entry.id === pokemon.pokemonId);
  if (!variety) return { status: "variety-unknown" };
  const game = references.versions.find((entry) => entry.identifier === version);
  if (!game) return { status: "coverage-unknown" };

  const expectedCount = variety.encounterCounts[game.id] ?? 0;
  if (expectedCount > 0) {
    return { status: "rows", pokemonId: variety.id, versionId: game.id, expectedCount };
  }
  const coverage = references.encounterCoverage.find((entry) => entry.versionId === game.id);
  if (!coverage) return { status: "coverage-unknown" };
  return { status: coverage.rows === 0 ? "game-empty" : "variety-empty" };
}

export function groupEncounters(rows: readonly Encounter[], versionId: number): EncounterPlace[] {
  const groups = new Map<string, EncounterGroup>();
  for (const row of rows) {
    if (row.versionId !== versionId) continue;
    const key = `${row.location.id}:${row.area.id}:${row.method.id}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else
      groups.set(key, { location: row.location, area: row.area, method: row.method, rows: [row] });
  }

  const sorted = [...groups.values()].sort(
    (a, b) => a.location.id - b.location.id || a.area.id - b.area.id || a.method.id - b.method.id,
  );
  const places: EncounterPlace[] = [];
  for (const group of sorted) {
    const place = places.at(-1);
    if (place?.location.id === group.location.id) {
      place.groups.push(group);
      place.count += group.rows.length;
    } else {
      places.push({ location: group.location, groups: [group], count: group.rows.length });
    }
  }
  return places;
}
