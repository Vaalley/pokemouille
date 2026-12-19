import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type * as LoaderModule from "./loader.ts";

vi.mock("$app/paths", () => ({
  asset: (path: string) => `/${path}`,
  resolve: (route: string, params: Record<string, string>) =>
    route.replace(/\[(\w+)\]/g, (_, key: string) => params[key]!),
}));

// Dynamic import is required: module-level promise caches must be fresh per test, so the
// module is re-evaluated after vi.resetModules().
let loader: typeof LoaderModule;
beforeEach(async () => {
  vi.stubEnv("DATASET_REVISION", "a");
  vi.resetModules();
  loader = await import("./loader.ts");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const json = (value: unknown) => new Response(JSON.stringify(value));
const speciesData = (id: number) => ({
  id,
  eggGroupIds: [],
  pokedexNumbers: [],
  sourceCounts: { eggGroupIds: 0, pokedexNumbers: 0 },
  varieties: [],
});
const species = (id: number) => json(speciesData(id));

describe("download measurements", () => {
  const reports: unknown[] = [];
  beforeEach(async () => {
    reports.length = 0;
    vi.stubEnv("PROD", true);
    vi.stubGlobal("window", { navigator: {}, location: new URL("http://localhost:4173/en/") });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/_metrics") {
        reports.push(JSON.parse(init?.body as string));
        throw new Error("Reporting unavailable");
      }
      if (url === "/learners/a/85.json") return json({ moveId: 85, pokemon: [], groups: {} });
      if (url === "/move-previews/a/en/2.json") return json([]);
      return new Response(null, { status: 404 });
    });
    vi.resetModules();
    loader = await import("./loader.ts");
  });

  it("counts a shared download once through JSON decoding, not once per cache hit", async () => {
    let now = 15;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const fetchImpl = async () => {
      now = 23;
      const response = species(25);
      const read = response.json.bind(response);
      vi.spyOn(response, "json").mockImplementation(() => {
        now = 44;
        return read();
      });
      return response;
    };
    const load = () => loader.getSpecies(25, fetchImpl);
    const [first, second] = await Promise.all([load(), load()]);
    expect(first).toBe(second);
    expect(await load()).toBe(first);
    expect(reports).toEqual([{ name: "data", resource: "species", outcome: "ok", value: 29 }]);
  });

  it("distinguishes failed attempts and a successful retry without leaking error text", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("private"))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response("{"))
      .mockResolvedValueOnce(json([]));
    for (const kind of ["network", "not-found", "network", "invalid"]) {
      await expect(loader.getGames(fetchImpl)).rejects.toMatchObject({ kind });
    }
    await expect(loader.getGames(fetchImpl)).resolves.toEqual([]);
    expect(reports).toEqual(
      ["network", "not-found", "http", "invalid", "ok"].map((outcome) => ({
        name: "data",
        resource: "games",
        outcome,
        value: expect.any(Number),
      })),
    );
  });

  it("measures derived downloads including schema failures without any route parameters", async () => {
    await expect(loader.getMoveLearners(85)).resolves.toMatchObject({ moveId: 85 });
    await expect(loader.getMovePreviews("en", 2)).rejects.toMatchObject({ kind: "invalid" });
    expect(reports).toEqual([
      { name: "data", resource: "learners", outcome: "ok", value: expect.any(Number) },
      { name: "data", resource: "move-previews", outcome: "invalid", value: expect.any(Number) },
    ]);
  });
});

const referenceAssets = [
  {
    name: "getPokemonReferences",
    load: (fetchImpl: typeof fetch) => loader.getPokemonReferences(fetchImpl),
    path: "pokemon-references.json",
    value: {
      versions: [],
      versionGroups: [],
      abilities: [],
      moves: [],
      items: [],
      eggGroups: [],
      pokedexes: [],
      regions: [],
      machines: [],
      encounterCoverage: [],
    },
  },
  {
    name: "getSearchReferences",
    load: (fetchImpl: typeof fetch) => loader.getSearchReferences("en", fetchImpl),
    path: "search/references/en.json",
    value: { moves: [], abilities: [], items: [] },
  },
  {
    name: "getAbilityDescriptions",
    load: (fetchImpl: typeof fetch) => loader.getAbilityDescriptions(9, fetchImpl),
    path: "abilities/9.json",
    value: { id: 9, flavorTexts: [], effects: [] },
  },
];

/** Fake static host: each route answers a request; unknown URLs are 404. */
function host(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    const route = routes[url];
    return route ? route() : new Response(null, { status: 404 });
  }) as typeof fetch;
  return {
    fetchImpl,
    count: (url: string) => calls.filter((call) => call === url).length,
    calls,
  };
}

describe("snapshot loader", () => {
  it("loads from the built revision without requesting the manifest", async () => {
    const { fetchImpl, calls } = host({ "/data/revisions/a/details/25.json": () => species(25) });
    await expect(loader.getSpecies(25, fetchImpl)).resolves.toMatchObject({ id: 25 });
    expect(calls).toEqual(["/data/revisions/a/details/25.json"]);
  });

  it("fails without fetching when the site was built without a dataset", async () => {
    vi.stubEnv("DATASET_REVISION", "");
    const { fetchImpl, calls } = host({});
    await expect(loader.getGames(fetchImpl)).rejects.toThrow("built without a published dataset");
    expect(calls).toEqual([]);
  });

  it("reports a species missing from the revision as not found", async () => {
    const { fetchImpl } = host({});
    await expect(loader.getSpecies(9999, fetchImpl)).rejects.toMatchObject({ kind: "not-found" });
  });

  it("shares one in-flight fetch between concurrent identical requests", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { fetchImpl, count } = host({
      "/data/revisions/a/details/25.json": async () => {
        await gate;
        return species(25);
      },
    });
    const first = loader.getSpecies(25, fetchImpl);
    const second = loader.getSpecies(25, fetchImpl);
    await vi.waitFor(() => expect(count("/data/revisions/a/details/25.json")).toBe(1));
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    expect(count("/data/revisions/a/details/25.json")).toBe(1);
  });

  it("evicts a rejected asset load so a retry fetches again", async () => {
    let attempts = 0;
    const { fetchImpl, count } = host({
      "/data/revisions/a/details/25.json": () =>
        ++attempts === 1 ? new Response(null, { status: 503 }) : species(25),
    });
    await expect(loader.getSpecies(25, fetchImpl)).rejects.toMatchObject({ kind: "network" });
    await expect(loader.getSpecies(25, fetchImpl)).resolves.toMatchObject({ id: 25 });
    expect(count("/data/revisions/a/details/25.json")).toBe(2);
  });

  it("loads games from their own asset without fetching references", async () => {
    const games = [{ version: { identifier: "scarlet" } }];
    const { fetchImpl, count } = host({ "/data/revisions/a/games.json": () => json(games) });
    await expect(loader.getGames(fetchImpl)).resolves.toEqual(games);
    await loader.getGames(fetchImpl);
    expect(count("/data/revisions/a/games.json")).toBe(1);
    expect(count("/data/revisions/a/references.json")).toBe(0);
  });

  it("retains nullable move stats and exact machine mappings without loading full references", async () => {
    const value = {
      versions: [],
      versionGroups: [],
      abilities: [],
      items: [],
      eggGroups: [],
      pokedexes: [],
      regions: [],
      encounterCoverage: [],
      moves: [{ id: 85, damageClassId: 3, power: null, accuracy: null, pp: null, priority: -1 }],
      machines: [{ id: 1, number: 1001, versionGroupId: 20, itemId: 1131, moveId: 85 }],
    };
    const { fetchImpl, count } = host({
      "/data/revisions/a/pokemon-references.json": () => json(value),
    });
    await expect(loader.getPokemonReferences(fetchImpl)).resolves.toEqual(value);
    expect(count("/data/revisions/a/references.json")).toBe(0);
  });

  it("rejects compact references missing machine coverage or move battle columns", async () => {
    const value = {
      versions: [],
      versionGroups: [],
      abilities: [],
      items: [],
      eggGroups: [],
      pokedexes: [],
      regions: [],
      encounterCoverage: [],
      machines: [],
      moves: [{ id: 85, power: null, accuracy: null, pp: null, priority: 0 }],
    };
    const { fetchImpl } = host({ "/data/revisions/a/pokemon-references.json": () => json(value) });
    await expect(loader.getPokemonReferences(fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects truncated encounter counts and accepts a counted empty collection", async () => {
    let complete = false;
    const { fetchImpl, count } = host({
      "/data/revisions/a/details/25.json": () =>
        json({
          ...speciesData(25),
          varieties: [
            {
              id: 25,
              cries: { latest: null, legacy: null },
              encounterCounts: {},
              sourceCounts: { encounters: complete ? 0 : 1 },
            },
          ],
        }),
    });
    await expect(loader.getSpecies(25, fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
    complete = true;
    await expect(loader.getSpecies(25, fetchImpl)).resolves.toMatchObject({
      varieties: [{ encounterCounts: {}, sourceCounts: { encounters: 0 } }],
    });
    expect(count("/data/revisions/a/details/25.json")).toBe(2);
  });

  it.each(["eggGroups", "pokedexes", "regions"])(
    "rejects schema-2 compact references missing %s",
    async (field) => {
      const value = { ...referenceAssets[0]!.value };
      Reflect.deleteProperty(value, field);
      const { fetchImpl } = host({
        "/data/revisions/a/pokemon-references.json": () => json(value),
      });
      await expect(loader.getPokemonReferences(fetchImpl)).rejects.toMatchObject({
        kind: "invalid",
      });
    },
  );

  it.each(["eggGroupIds", "pokedexNumbers"])(
    "rejects missing or independently truncated species %s",
    async (field) => {
      const value = speciesData(25);
      Reflect.deleteProperty(value, field);
      const { fetchImpl } = host({ "/data/revisions/a/details/25.json": () => json(value) });
      await expect(loader.getSpecies(25, fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
      Reflect.set(value, field, []);
      Reflect.set(value.sourceCounts, field, 1);
      await expect(loader.getSpecies(25, fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
      Reflect.set(value.sourceCounts, field, 0);
      await expect(loader.getSpecies(25, fetchImpl)).resolves.toMatchObject({ id: 25 });
    },
  );

  it("checks cry URLs without fetching encounters and rejects wrong or incomplete game rows", async () => {
    const variety = {
      id: 25,
      cries: { latest: null, legacy: null },
      encounterCounts: { 1: 1 },
      sourceCounts: { encounters: 1 },
    };
    const shard = {
      pokemonId: 25,
      versionId: 1,
      rows: [
        {
          id: 1,
          versionId: 1,
          location: { regionId: 1 },
          area: {},
          method: {},
          minLevel: 2,
          maxLevel: 5,
          slot: { rarity: 5, versionGroupId: 1 },
          conditions: [],
          sourceCounts: { conditions: 0 },
        },
      ],
    };
    const value = { ...speciesData(25), varieties: [variety] };
    const url = "/data/revisions/a/encounters/25/1.json";
    const { fetchImpl, count } = host({
      "/data/revisions/a/details/25.json": () => json(value),
      [url]: () => json(shard),
    });
    Reflect.deleteProperty(variety.cries, "legacy");
    await expect(loader.getSpecies(25, fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
    Reflect.set(variety.cries, "legacy", null);
    await expect(loader.getSpecies(25, fetchImpl)).resolves.toEqual(value);
    expect(count(url)).toBe(0);
    const load = () => loader.getEncounters(25, 1, 1, fetchImpl);
    const row = shard.rows.pop()!;
    await expect(load()).rejects.toMatchObject({ kind: "invalid" });
    shard.rows.push(row);
    shard.pokemonId = 26;
    await expect(load()).rejects.toMatchObject({ kind: "invalid" });
    shard.pokemonId = 25;
    row.versionId = 2;
    await expect(load()).rejects.toMatchObject({ kind: "invalid" });
    row.versionId = 1;
    Reflect.deleteProperty(row.location, "regionId");
    await expect(load()).rejects.toMatchObject({ kind: "invalid" });
    Reflect.set(row.location, "regionId", null);
    const [a, b] = await Promise.all([load(), load()]);
    expect(a).toEqual(shard.rows);
    expect(b).toBe(a);
    expect(count(url)).toBe(5);
  });

  it("does not reuse resource names from another language", async () => {
    const names = (name: string) => ({ moves: [], abilities: [], items: [{ name }] });
    const { fetchImpl } = host({
      "/data/revisions/a/search/references/en.json": () => json(names("Thunder Stone")),
      "/data/revisions/a/search/references/fr.json": () => json(names("Pierre Foudre")),
    });
    await expect(loader.getSearchReferences("en", fetchImpl)).resolves.toEqual(
      names("Thunder Stone"),
    );
    await expect(loader.getSearchReferences("fr", fetchImpl)).resolves.toEqual(
      names("Pierre Foudre"),
    );
  });

  describe.each(referenceAssets)("$name", ({ load, path, value }) => {
    it("shares its compact asset between concurrent loads without fetching full references", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const url = `/data/revisions/a/${path}`;
      const { fetchImpl, count } = host({
        [url]: async () => {
          await gate;
          return json(value);
        },
      });
      const first = load(fetchImpl);
      const second = load(fetchImpl);
      await vi.waitFor(() => expect(count(url)).toBe(1));
      release();
      const [a, b] = await Promise.all([first, second]);
      expect(a).toEqual(value);
      expect(a).toBe(b);
      expect(await load(fetchImpl)).toBe(a);
      expect(count(url)).toBe(1);
      expect(count("/data/revisions/a/references.json")).toBe(0);
    });

    it("retries an invalid compact asset", async () => {
      let attempts = 0;
      const url = `/data/revisions/a/${path}`;
      const { fetchImpl, count } = host({ [url]: () => json(++attempts === 1 ? {} : value) });
      await expect(load(fetchImpl)).rejects.toMatchObject({ kind: "invalid" });
      await expect(load(fetchImpl)).resolves.toEqual(value);
      expect(count(url)).toBe(2);
    });
  });
});
