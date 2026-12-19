import { asset, resolve } from "$app/paths";
import type { AssetPath } from "$app/types";
import { datasetFiles } from "../../../../../packages/pokemon-data/src/index.ts";
import type {
  AbilityDescriptions,
  Encounter,
  EvolutionChainProjection,
  GameOption,
  Language,
  LocalizedText,
  PokemonReferences,
  SearchEntry,
  SearchReferences,
  SpeciesDetails,
} from "../../../../../packages/pokemon-data/src/index.ts";
import type { Outcome, Resource } from "../../../metrics.ts";
import { beginDownload } from "../metrics.ts";
import { datasetPath } from "./dataset.ts";
import { parseMoveLearners, type MoveLearners } from "./moveset.ts";

export class DataError extends Error {
  readonly kind: "not-found" | "network" | "invalid";
  constructor(kind: DataError["kind"], message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DataError";
    this.kind = kind;
  }
}

/**
 * Promise cache keyed by revision-relative file: concurrent requests share one fetch,
 * the least recently used entry is dropped beyond `limit`, and rejected loads are
 * evicted so a retry fetches again.
 */
class PromiseCache<T> {
  readonly #entries = new Map<string, Promise<T>>();
  readonly #limit: number;
  constructor(limit: number) {
    this.#limit = limit;
  }
  get(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.#entries.get(key);
    if (existing) {
      this.#entries.delete(key);
      this.#entries.set(key, existing);
      return existing;
    }
    const promise = load();
    this.#entries.set(key, promise);
    promise.catch(() => {
      if (this.#entries.get(key) === promise) this.#entries.delete(key);
    });
    if (this.#entries.size > this.#limit) {
      const oldest = this.#entries.keys().next();
      if (!oldest.done) this.#entries.delete(oldest.value);
    }
    return promise;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);
const isNullableInteger = (value: unknown): boolean => value === null || isInteger(value);

function hasMoveListStats(value: unknown): boolean {
  return (
    isObject(value) &&
    isInteger(value.damageClassId) &&
    isNullableInteger(value.power) &&
    isNullableInteger(value.accuracy) &&
    isNullableInteger(value.pp) &&
    isInteger(value.priority)
  );
}

function hasEncounterCounts(value: Record<string, unknown>): boolean {
  if (!isObject(value.encounterCounts) || !isObject(value.sourceCounts)) return false;
  let total = 0;
  for (const [version, count] of Object.entries(value.encounterCounts)) {
    if (!/^[1-9]\d*$/.test(version) || !isInteger(count) || count < 1) return false;
    total += count;
  }
  return total === value.sourceCounts.encounters;
}

function validEncounters(rows: unknown[], versionId: number): boolean {
  return rows.every(
    (row) =>
      isObject(row) &&
      isInteger(row.id) &&
      row.versionId === versionId &&
      isObject(row.location) &&
      isNullableInteger(row.location.regionId) &&
      isObject(row.area) &&
      isObject(row.method) &&
      isInteger(row.minLevel) &&
      isInteger(row.maxLevel) &&
      isObject(row.slot) &&
      isInteger(row.slot.rarity) &&
      isInteger(row.slot.versionGroupId) &&
      Array.isArray(row.conditions) &&
      isObject(row.sourceCounts) &&
      row.sourceCounts.conditions === row.conditions.length,
  );
}

// Time only actual downloads, inside the promise cache, through parsing and validation.
async function downloadJson<T>(
  resource: Resource,
  url: string,
  fetchImpl: typeof fetch,
  parse: (value: unknown) => T,
): Promise<T> {
  const finish = beginDownload(resource, url);
  let outcome: Outcome = "network";
  try {
    const response = await fetchImpl(url);
    if (response.status === 404) {
      outcome = "not-found";
      throw new DataError("not-found", `${url} was not found`);
    }
    if (!response.ok) {
      outcome = "http";
      throw new DataError("network", `${url} responded with HTTP ${response.status}`);
    }
    outcome = "invalid";
    const value: unknown = await response.json();
    const result = parse(value);
    outcome = "ok";
    return result;
  } catch (cause) {
    if (cause instanceof DataError) throw cause;
    if (outcome === "network") throw new DataError("network", `Could not fetch ${url}`, { cause });
    throw new DataError("invalid", `${url} is not valid JSON`, { cause });
  } finally {
    finish?.(outcome);
  }
}

function loadJson<T>(
  resource: Resource,
  file: string,
  fetchImpl: typeof fetch,
  isValid: (value: unknown) => boolean,
): Promise<T> {
  const url = asset(datasetPath(file) as AssetPath);
  return downloadJson(resource, url, fetchImpl, (value) => {
    if (!isValid(value)) throw new DataError("invalid", `${url} has an unexpected shape`);
    return value as T;
  });
}

const pokemonReferencesCache = new PromiseCache<PokemonReferences>(1);
const searchReferencesCache = new PromiseCache<SearchReferences>(3);
const abilityCache = new PromiseCache<AbilityDescriptions>(24);
const encountersCache = new PromiseCache<{ rows: Encounter[] }>(8);
const gamesCache = new PromiseCache<GameOption[]>(1);
const searchCache = new PromiseCache<SearchEntry[]>(3);
const speciesCache = new PromiseCache<SpeciesDetails>(24);
const evolutionCache = new PromiseCache<EvolutionChainProjection>(24);
type MovePreviews = Partial<Record<number, LocalizedText>>;
const movePreviewsCache = new PromiseCache<MovePreviews>(4);
const learnerCache = new PromiseCache<MoveLearners>(24);

export async function getMoveLearners(moveId: number): Promise<MoveLearners> {
  const revision = import.meta.env.DATASET_REVISION;
  if (!revision) throw new DataError("invalid", "This site was built without a published dataset");
  const url = resolve("/learners/[revision]/[move].json", { revision, move: String(moveId) });
  return learnerCache.get(url, () =>
    downloadJson("learners", url, fetch, (value) => parseMoveLearners(value, moveId)),
  );
}

export async function getMovePreviews(
  lang: Language,
  versionGroupId: number,
): Promise<MovePreviews> {
  const revision = import.meta.env.DATASET_REVISION;
  if (!revision) throw new DataError("invalid", "This site was built without a published dataset");
  const url = resolve("/move-previews/[revision]/[lang]/[group].json", {
    revision,
    lang,
    group: String(versionGroupId),
  });
  return movePreviewsCache.get(url, () =>
    downloadJson("move-previews", url, fetch, (value) => {
      if (!isObject(value)) throw new DataError("invalid", `${url} has an unexpected shape`);
      return value as MovePreviews;
    }),
  );
}

export async function getPokemonReferences(
  fetchImpl: typeof fetch = fetch,
): Promise<PokemonReferences> {
  const file = datasetFiles.pokemonReferences;
  return pokemonReferencesCache.get(file, () =>
    loadJson(
      "references",
      file,
      fetchImpl,
      (value) =>
        isObject(value) &&
        Array.isArray(value.versions) &&
        Array.isArray(value.versionGroups) &&
        Array.isArray(value.abilities) &&
        Array.isArray(value.moves) &&
        value.moves.every(hasMoveListStats) &&
        Array.isArray(value.items) &&
        Array.isArray(value.eggGroups) &&
        Array.isArray(value.regions) &&
        Array.isArray(value.pokedexes) &&
        value.pokedexes.every(
          (row) =>
            isObject(row) &&
            isInteger(row.id) &&
            typeof row.isMainSeries === "boolean" &&
            isNullableInteger(row.regionId) &&
            Array.isArray(row.versionGroupIds) &&
            row.versionGroupIds.every(isInteger),
        ) &&
        Array.isArray(value.machines) &&
        value.machines.every(
          (row) =>
            isObject(row) &&
            isInteger(row.id) &&
            isInteger(row.number) &&
            isInteger(row.versionGroupId) &&
            isInteger(row.itemId) &&
            isInteger(row.moveId),
        ) &&
        Array.isArray(value.encounterCoverage) &&
        value.encounterCoverage.every(
          (row) => isObject(row) && isInteger(row.versionId) && isInteger(row.rows),
        ),
    ),
  );
}

export async function getAbilityDescriptions(
  abilityId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AbilityDescriptions> {
  const file = datasetFiles.abilityDescriptions(abilityId);
  return abilityCache.get(file, () =>
    loadJson(
      "ability",
      file,
      fetchImpl,
      (value) =>
        isObject(value) &&
        value.id === abilityId &&
        Array.isArray(value.flavorTexts) &&
        value.flavorTexts.every(
          (row) =>
            isObject(row) &&
            isInteger(row.languageId) &&
            isInteger(row.versionGroupId) &&
            typeof row.text === "string",
        ) &&
        Array.isArray(value.effects) &&
        value.effects.every(
          (row) => isObject(row) && isInteger(row.languageId) && typeof row.effect === "string",
        ),
    ),
  );
}

export async function getEncounters(
  pokemonId: number,
  versionId: number,
  expectedCount: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Encounter[]> {
  const file = datasetFiles.encounters(pokemonId, versionId);
  const { rows } = await encountersCache.get(file, () =>
    loadJson(
      "encounters",
      file,
      fetchImpl,
      (value) =>
        isObject(value) &&
        value.pokemonId === pokemonId &&
        value.versionId === versionId &&
        Array.isArray(value.rows) &&
        value.rows.length === expectedCount &&
        validEncounters(value.rows, versionId),
    ),
  );
  return rows;
}

export async function getSearchReferences(
  language: Language,
  fetchImpl: typeof fetch = fetch,
): Promise<SearchReferences> {
  const file = datasetFiles.searchReferences(language);
  return searchReferencesCache.get(file, () =>
    loadJson(
      "index-references",
      file,
      fetchImpl,
      (value) =>
        isObject(value) &&
        Array.isArray(value.moves) &&
        Array.isArray(value.abilities) &&
        Array.isArray(value.items),
    ),
  );
}

/** Main-series games, without loading the full references. */
export async function getGames(fetchImpl: typeof fetch = fetch): Promise<GameOption[]> {
  const file = datasetFiles.games;
  return gamesCache.get(file, () => loadJson("games", file, fetchImpl, Array.isArray));
}

export async function getSpecies(
  speciesId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<SpeciesDetails> {
  const file = datasetFiles.details(speciesId);
  return speciesCache.get(file, () =>
    loadJson(
      "species",
      file,
      fetchImpl,
      (value) =>
        isObject(value) &&
        value.id === speciesId &&
        Array.isArray(value.eggGroupIds) &&
        value.eggGroupIds.every(isInteger) &&
        Array.isArray(value.pokedexNumbers) &&
        value.pokedexNumbers.every(
          (row) => isObject(row) && isInteger(row.pokedexId) && isInteger(row.number),
        ) &&
        isObject(value.sourceCounts) &&
        value.sourceCounts.eggGroupIds === value.eggGroupIds.length &&
        value.sourceCounts.pokedexNumbers === value.pokedexNumbers.length &&
        Array.isArray(value.varieties) &&
        value.varieties.every(
          (row) =>
            isObject(row) &&
            isInteger(row.id) &&
            hasEncounterCounts(row) &&
            isObject(row.cries) &&
            (row.cries.latest === null || typeof row.cries.latest === "string") &&
            (row.cries.legacy === null || typeof row.cries.legacy === "string"),
        ),
    ),
  );
}

export async function getEvolutionChain(
  chainId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<EvolutionChainProjection> {
  const file = datasetFiles.evolution(chainId);
  return evolutionCache.get(file, () =>
    loadJson(
      "evolution",
      file,
      fetchImpl,
      (value) => isObject(value) && value.chainId === chainId && Array.isArray(value.nodes),
    ),
  );
}

export async function getSearchIndex(
  lang: Language,
  fetchImpl: typeof fetch = fetch,
): Promise<SearchEntry[]> {
  const file = datasetFiles.search(lang);
  return searchCache.get(file, () => loadJson("index", file, fetchImpl, Array.isArray));
}
