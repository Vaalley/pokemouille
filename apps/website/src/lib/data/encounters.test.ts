import { describe, expect, it } from "vite-plus/test";
import type { Encounter, NamedResource } from "../../../../../packages/pokemon-data/src/index.ts";
import { groupEncounters, resolveEncounters } from "./encounters.ts";

function resource(id: number, identifier: string): NamedResource {
  return { id, identifier, names: [{ languageId: 9, name: identifier }] };
}

function encounter(id: number, versionId = 1): Encounter {
  return {
    id,
    versionId,
    location: { ...resource(1, "route-1"), regionId: 1 },
    area: resource(1, "route-1-area"),
    method: resource(1, "walk"),
    minLevel: 2,
    maxLevel: 4,
    slot: { id, versionGroupId: 1, slot: id, rarity: 20 },
    conditions: [],
    sourceCounts: { conditions: 0 },
  };
}

const references = {
  versions: [
    { id: 1, identifier: "red", versionGroupId: 1, names: [] },
    { id: 2, identifier: "blue", versionGroupId: 1, names: [] },
    { id: 3, identifier: "scarlet", versionGroupId: 25, names: [] },
  ],
  encounterCoverage: [
    { versionId: 1, rows: 100 },
    { versionId: 2, rows: 100 },
    { versionId: 3, rows: 0 },
  ],
};
const pokemon = { pokemonId: 25, status: "available" as const };

function variety(id: number, encounterCounts: Record<number, number>) {
  return { id, encounterCounts };
}

describe("resolveEncounters", () => {
  it("uses the exact version, never another version in the same group", () => {
    const varieties = [variety(25, { 1: 2, 2: 1 })];
    expect(resolveEncounters({ varieties, pokemon, version: "blue", references })).toEqual({
      status: "rows",
      pokemonId: 25,
      versionId: 2,
      expectedCount: 1,
    });
    expect(resolveEncounters({ varieties, pokemon, version: "red-blue", references }).status).toBe(
      "coverage-unknown",
    );
  });

  it("never borrows another variety's encounters or falls back to the default variety", () => {
    const varieties = [variety(25, { 1: 1, 2: 3 }), variety(10025, { 1: 2 })];
    const result = resolveEncounters({
      varieties,
      pokemon: { ...pokemon, pokemonId: 10025 },
      version: "red",
      references,
    });
    expect(result).toEqual({ status: "rows", pokemonId: 10025, versionId: 1, expectedCount: 2 });
    expect(
      resolveEncounters({
        varieties,
        pokemon: { ...pokemon, pokemonId: 10025 },
        version: "blue",
        references,
      }).status,
    ).toBe("variety-empty");
    expect(
      resolveEncounters({
        varieties,
        pokemon: { ...pokemon, pokemonId: 999 },
        version: "red",
        references,
      }).status,
    ).toBe("variety-unknown");
  });

  it("distinguishes zero global source rows, missing coverage, and no rows for this variety", () => {
    const varieties = [variety(25, { 1: 0, 2: 3 })];
    expect(resolveEncounters({ varieties, pokemon, version: "scarlet", references }).status).toBe(
      "game-empty",
    );
    expect(resolveEncounters({ varieties, pokemon, version: "red", references }).status).toBe(
      "variety-empty",
    );
    expect(
      resolveEncounters({
        varieties,
        pokemon,
        version: "red",
        references: { ...references, encounterCoverage: [] },
      }).status,
    ).toBe("coverage-unknown");
    const populated = resolveEncounters({
      varieties: [variety(25, { 1: 1 })],
      pokemon,
      version: "red",
      references: { ...references, encounterCoverage: [] },
    });
    expect(populated.status).toBe("rows");
  });

  it("does not present encounters as applicable to not-introduced or unknown forms", () => {
    const varieties = [variety(25, { 1: 1 })];
    for (const status of ["not-introduced", "unknown"] as const) {
      const result = resolveEncounters({
        varieties,
        pokemon: { ...pokemon, status },
        version: "red",
        references,
      });
      expect(result).toEqual({ status });
    }
  });
});

describe("groupEncounters", () => {
  it("filters out rows from sibling games in the same version group", () => {
    const blue = encounter(2, 2);
    const places = groupEncounters([encounter(1), blue], 2);
    expect(places.flatMap((place) => place.groups.flatMap((group) => group.rows))).toEqual([blue]);
  });

  it("keeps conditional and overlapping slots separate without aggregating rarity", () => {
    const morning = encounter(1);
    morning.conditions = [
      { ...resource(1, "morning"), condition: resource(1, "time"), isDefault: false },
    ];
    morning.sourceCounts.conditions = 1;
    const swarm = encounter(2);
    swarm.conditions = [
      { ...resource(2, "swarm-no"), condition: resource(2, "swarm"), isDefault: true },
      { ...resource(3, "winter"), condition: resource(3, "season"), isDefault: false },
    ];
    swarm.sourceCounts.conditions = 2;
    const groups = groupEncounters([morning, swarm], 1)[0]?.groups;
    expect(groups).toHaveLength(1);
    expect(groups?.[0]?.rows).toEqual([morning, swarm]);
    expect(groups?.[0]?.rows.map((row) => row.slot.rarity)).toEqual([20, 20]);
    expect(groups?.[0]?.rows[1]?.conditions.map((condition) => condition.isDefault)).toEqual([
      true,
      false,
    ]);
  });

  it("orders places, areas and methods while preserving source counts and level ranges", () => {
    const first = encounter(1);
    const cave = { ...encounter(2), area: resource(2, "basement"), minLevel: 8, maxLevel: 10 };
    const fishing = { ...encounter(3), method: resource(2, "old-rod") };
    const next = { ...encounter(4), location: { ...resource(2, "route-2"), regionId: 1 } };
    const places = groupEncounters([next, cave, fishing, first], 1);
    expect(places.map((place) => [place.location.id, place.count])).toEqual([
      [1, 3],
      [2, 1],
    ]);
    expect(places[0]?.groups.map((group) => group.rows)).toEqual([[first], [fishing], [cave]]);
    expect(places[1]?.groups[0]?.rows).toEqual([next]);
  });
});
