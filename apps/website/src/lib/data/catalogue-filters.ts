import { normalizeSearchText } from "../search/rank.ts";
import { parseWholeNumber } from "./home-filters.ts";
import type { ResourceCatalogue, ResourceEntry, ResourceKind } from "./resource-catalogue.ts";

const PAGE_SIZE = 48;

/** Page the final, filtered order. Abilities always use the full list. */
export function paginateResources(
  entries: ResourceEntry[],
  kind: ResourceKind,
  page: string | null,
) {
  const pageCount = kind === "ability" ? 1 : Math.ceil(entries.length / PAGE_SIZE);
  const resultPage =
    pageCount > 1 ? Math.min(Math.max(1, parseWholeNumber(page) ?? 1), pageCount) : 1;
  const offset = (resultPage - 1) * PAGE_SIZE;
  const visibleEntries = pageCount > 1 ? entries.slice(offset, offset + PAGE_SIZE) : entries;
  return { pageCount, resultPage, offset, visibleEntries };
}

export interface CatalogueFilters {
  q: string;
  type: number | null;
  category: number | null;
}

/** Malformed and unknown IDs mean all, as on the National Pokédex. */
export function readCatalogueFilters(
  params: Pick<URLSearchParams, "get">,
  catalogue: ResourceCatalogue,
): CatalogueFilters {
  const type = parseWholeNumber(params.get("type"));
  const category = parseWholeNumber(params.get("category"));
  return {
    q: params.get("q") ?? "",
    type: type !== null && catalogue.types.some((row) => row.id === type) ? type : null,
    category: category !== null && catalogue.categories.includes(category) ? category : null,
  };
}

/** Filter and sort edits restart paged lists without losing the selected game. */
export function catalogueFiltersUrl(
  url: { readonly href: string },
  filters: CatalogueFilters,
  kind: ResourceKind,
): URL {
  const next = new URL(url.href);
  for (const key of ["q", "type", "category", "form"]) next.searchParams.delete(key);
  if (kind !== "ability") next.searchParams.delete("page");
  if (filters.q) next.searchParams.set("q", filters.q);
  if (filters.type !== null) next.searchParams.set("type", String(filters.type));
  if (filters.category !== null) next.searchParams.set("category", String(filters.category));
  return next;
}

export interface PreparedResource {
  entry: ResourceEntry;
  names: string[];
}

export function prepareResources(entries: readonly ResourceEntry[]): PreparedResource[] {
  return entries.map((entry) => ({
    entry,
    names: [
      entry.name.text,
      entry.englishName,
      entry.identifier,
      entry.identifier.replaceAll("-", " "),
    ].map(normalizeSearchText),
  }));
}

/** Localized and canonical aliases share normalization; move facets combine with AND. */
export function filterResources(
  prepared: readonly PreparedResource[],
  filters: CatalogueFilters,
): ResourceEntry[] {
  const query = normalizeSearchText(filters.q);
  return prepared
    .filter(
      ({ entry, names }) =>
        (!query || names.some((name) => name.includes(query))) &&
        (filters.type === null || entry.typeId === filters.type) &&
        (filters.category === null || entry.damageClassId === filters.category),
    )
    .map(({ entry }) => entry);
}
