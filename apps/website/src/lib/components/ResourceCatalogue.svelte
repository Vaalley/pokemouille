<script lang="ts">
  import { onMount, tick } from "svelte";
  import { pushState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "./GameSelector.svelte";
  import MoveIcon from "./MoveIcon.svelte";
  import DamageClassIcon from "./DamageClassIcon.svelte";
  import AbilityIcon from "./AbilityIcon.svelte";
  import ItemIcon from "./ItemIcon.svelte";
  import Localized from "./pokemon/Localized.svelte";
  import TypeBadge from "./TypeBadge.svelte";
  import { catalogueFiltersUrl, filterResources, prepareResources, readCatalogueFilters, type CatalogueFilters } from "#lib/data/catalogue-filters.ts";
  import { MOVE_SORTS, readMoveSort, sortMoves, type MoveSort, type ResourceCatalogue } from "#lib/data/resource-catalogue.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/catalogues.ts";

  let { lang, catalogue }: { lang: Language; catalogue: ResourceCatalogue } = $props();
  let mounted = $state(false);
  const id = $props.id();
  const selectedVersion = getSelectedVersion();
  onMount(() => { mounted = true; });
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  // Prerendered HTML cannot know query parameters: hydrate before showing results.
  const params = $derived(mounted ? currentUrl.searchParams : new URLSearchParams());
  const filters = $derived(readCatalogueFilters(params, catalogue));
  const prepared = $derived(prepareResources(catalogue.entries));
  const versionQuery = $derived.by(() => {
    const version = selectedVersion() ?? (mounted ? params.get("version") : null);
    return version ? `?version=${encodeURIComponent(version)}` : "";
  });
  const types = $derived(new Map(catalogue.types.map((type) => [type.id, type])));
  const sort = $derived(catalogue.kind === "move" ? readMoveSort(params) : "name");
  const filtered = $derived(filterResources(prepared, filters));
  const entries = $derived(catalogue.kind === "move" ? sortMoves(filtered, sort, lang) : filtered);
  const defaultEntries = $derived(catalogue.kind === "move" ? sortMoves(catalogue.entries, "name", lang) : catalogue.entries);
  const active = $derived(params.has("q") || params.has("type") || params.has("category") || (catalogue.kind === "move" && params.has("sort")));

  async function resetFilters() {
    update({ q: "", type: null, category: null }, "name");
    await tick();
    document.getElementById(`${id}-query`)?.focus();
  }

  function update(changes: Partial<CatalogueFilters>, nextSort: MoveSort = sort) {
    const next = catalogueFiltersUrl(currentUrl, { ...filters, ...changes });
    if (catalogue.kind === "move") {
      next.searchParams.delete("sort");
      if (nextSort !== "name") next.searchParams.set("sort", nextSort);
    }
    if (next.href !== currentUrl.href) pushState(next, page.state);
  }

  function categoryName(category: number) {
    return category === 1 ? t(lang, "status") : category === 2 ? t(lang, "physical") :
      category === 3 ? t(lang, "special") : t(lang, "unknown", { id: category });
  }
</script>

<svelte:head>
  <title>{t(lang, catalogue.kind)} | Pokémouille</title>
  <meta name="description" content={`${t(lang, catalogue.kind)}. ${t(lang, "intro")}`} />
</svelte:head>

<header class="page-masthead">
  <h1>{t(lang, catalogue.kind)}</h1>
  <p>{t(lang, "intro")}</p>
</header>

{#if mounted}
  <form class="page-toolbar catalogue-filters" onsubmit={(event) => event.preventDefault()} aria-label={t(lang, "filters")}>
    <div class="filter-field query-field">
      <label for="{id}-query">{t(lang, "query")}</label>
      <div class="search">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <circle cx="7" cy="7" r="4.25" stroke="currentColor" stroke-width="1.5" />
          <path d="m10.25 10.25 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" />
        </svg>
        <input id="{id}-query" type="search" name="q" value={filters.q} placeholder={t(lang, "placeholder")}
          oninput={(event) => update({ q: event.currentTarget.value })} />
      </div>
    </div>
    {#if catalogue.kind === "move"}
      <div class="filter-field">
        <label for="{id}-type">{t(lang, "type")}</label>
        <select id="{id}-type" name="type" value={filters.type ?? ""}
          onchange={(event) => update({ type: event.currentTarget.value ? Number(event.currentTarget.value) : null })}>
          <option value="">{t(lang, "allTypes")}</option>
          {#each catalogue.types as type (type.id)}
            <option value={type.id} lang={type.name.fallback && type.name.sourceLanguageId === 9 ? "en" : undefined}>{type.name.text}</option>
          {/each}
        </select>
      </div>
      <div class="filter-field">
        <label for="{id}-category">{t(lang, "category")}</label>
        <select id="{id}-category" name="category" value={filters.category ?? ""}
          onchange={(event) => update({ category: event.currentTarget.value ? Number(event.currentTarget.value) : null })}>
          <option value="">{t(lang, "allCategories")}</option>
          {#each catalogue.categories as category (category)}
            <option value={category}>{categoryName(category)}</option>
          {/each}
        </select>
      </div>
    {/if}
  </form>
{/if}

<div class="results-toolbar">
  <p class="page-meta result-count" role="status" aria-atomic="true">
    {#if mounted}{t(lang, "count", { filtered: entries.length, total: catalogue.entries.length })}{/if}
  </p>
  {#if active}
    <button type="button" class="page-action reset" onclick={resetFilters}>{t(lang, catalogue.kind === "move" ? "resetMoves" : "reset")}</button>
  {/if}
  <details class="page-disclosure catalogue-scope">
    <summary>{t(lang, catalogue.kind === "move" ? "aboutMoves" : "aboutList")}</summary>
    <p>{t(lang, "scope")}</p>
    <p>{t(lang, catalogue.kind === "move" ? "moveScope" : catalogue.kind === "ability" ? "abilityScope" : "itemScope")}</p>
  </details>
</div>

{#if mounted && catalogue.kind === "move" && entries.length > 0}
  <div class="mobile-sort">
    <label for="{id}-sort">{t(lang, "sort")}</label>
    <select id="{id}-sort" name="sort" value={sort}
      onchange={(event) => update({}, readMoveSort(new URLSearchParams({ sort: event.currentTarget.value })))}>
      {#each MOVE_SORTS as value (value)}
        <option value={value}>{t(lang, value === "name" ? "sortName" : value === "power" ? "sortPower" : value === "accuracy" ? "sortAccuracy" : "sortPp")}</option>
      {/each}
    </select>
  </div>
{/if}

{#snippet sortHeader(key: MoveSort)}
  {@const current = key === sort}
  <th scope="col" class:numeric={key !== "name"} aria-sort={current ? (key === "name" ? "ascending" : "descending") : undefined}>
    {#if mounted}
      <button class="sort-button" type="button" onclick={() => update({}, key)}>
        {t(lang, key)}
        <span class="sort-mark" aria-hidden="true">{current ? (key === "name" ? "▲" : "▼") : "↕"}</span>
      </button>
    {/if}
    <span class="sort-label">{t(lang, key)}</span>
  </th>
{/snippet}

{#snippet resourceList(rows: typeof entries)}
  {#if catalogue.kind === "move"}
    <div class="page-panel table-scroll" role="region" aria-label={t(lang, "move")} use:scrollable>
      <table class="move-list">
        <caption class="visually-hidden">{t(lang, "move")}</caption>
        <colgroup>
          <col />
          <col class="move-type-column" />
          <col class="move-category-column" />
          <col class="move-power-column" />
          <col class="move-accuracy-column" />
          <col class="move-pp-column" />
        </colgroup>
        <thead>
          <tr>
            {@render sortHeader("name")}
            <th scope="col">{t(lang, "type")}</th>
            <th scope="col">{t(lang, "category")}</th>
            {@render sortHeader("power")}
            {@render sortHeader("accuracy")}
            {@render sortHeader("pp")}
          </tr>
        </thead>
        <tbody>
          {#each rows as entry (entry.id)}
            {@const href = `${lang}/move/${entry.id}/${versionQuery}`}
            {@const type = entry.typeId === undefined ? undefined : types.get(entry.typeId)}
            <tr>
              <th scope="row">
                <a class="move-link" href={resolve(href as PathnameWithSearchOrHash)}>
                  <span class="move-icon"><MoveIcon typeId={entry.typeId} /></span>
                  <span class="move-name"><Localized text={entry.name} /></span>
                </a>
              </th>
              <td>{#if type}<TypeBadge typeId={type.id} name={type.name} />{:else}—{/if}</td>
              <td><span class="damage-class"><DamageClassIcon damageClassId={entry.damageClassId} /> {categoryName(entry.damageClassId ?? 0)}</span></td>
              <td class="numeric" class:sorted={sort === "power"} class:missing={entry.power == null || entry.power === 0}>{entry.power || "—"}</td>
              <td class="numeric" class:sorted={sort === "accuracy"} class:missing={entry.accuracy == null}>{entry.accuracy == null ? "—" : `${entry.accuracy}%`}</td>
              <td class="numeric" class:sorted={sort === "pp"} class:missing={entry.pp == null}>{entry.pp ?? "—"}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <ul class="resource-list" role="list" aria-label={t(lang, catalogue.kind)}>
      {#each rows as entry (entry.id)}
        {@const href = `${lang}/${catalogue.kind}/${entry.id}/${versionQuery}`}
        <li>
          <a href={resolve(href as PathnameWithSearchOrHash)}>
            <span class="resource-icon" aria-hidden="true">
              {#if catalogue.kind === "ability"}<AbilityIcon />
              {:else}<ItemIcon identifier={entry.identifier} />{/if}
            </span>
            <span class="resource-name"><Localized text={entry.name} /></span>
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="m4 2 4 4-4 4" stroke="currentColor" stroke-width="1.5" />
            </svg>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if !mounted}
  <noscript>
    <p>{t(lang, "javascript")}</p>
    <p>{t(lang, "count", { filtered: catalogue.entries.length, total: catalogue.entries.length })}</p>
    {@render resourceList(defaultEntries)}
  </noscript>
{:else}
  {#if entries.length === 0}<p class="page-panel catalogue-state" role="status">{t(lang, "empty")}</p>
  {:else}{@render resourceList(entries)}{/if}
{/if}

<style>
  .catalogue-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem 0.75rem;
    padding-block-end: 0.75rem;
    border-block-end: var(--border-width) solid var(--border);
  }
  .filter-field { display: grid; flex: 0 1 11rem; min-width: 0; gap: 0.25rem; }
  .query-field { flex: 1 1 18rem; }
  .query-field:only-child { flex: 0 1 33rem; }
  label { color: var(--muted); font-size: var(--data-label-size); font-weight: 600; }
  .search { position: relative; }
  .search svg {
    position: absolute;
    inset-inline-start: 0.625rem;
    inset-block-start: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    pointer-events: none;
  }
  input, select {
    width: 100%;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.375rem 0.5rem;
    border-radius: 0;
    background: var(--surface);
  }
  input { padding-inline-start: 2rem; }
  select { font-family: var(--font-display); }
  .results-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.75rem;
    margin-block: 0.125rem 0.25rem;
  }
  .result-count { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
  .catalogue-scope { margin-inline-start: auto; }
  .catalogue-scope[open] { flex: 1 1 100%; }
  .catalogue-scope p { margin-block: 0.25rem; }
  .results-toolbar .reset {
    min-height: 2.25rem;
    padding-inline: 0.375rem;
    border-color: transparent;
    font-size: 0.9375rem;
    text-decoration: underline;
    cursor: pointer;
  }
  .catalogue-state { margin: 0; padding: var(--data-padding); color: var(--muted); }
  .mobile-sort { display: none; }
  .resource-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: 0 1.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
    border-block-start: var(--border-width) solid var(--border-strong);
  }
  .resource-list li { min-width: 0; }
  .resource-list a {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr) max-content;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    height: 100%;
    padding: 0.25rem 0.5rem;
    border-block-end: var(--border-width) solid var(--border);
    font-size: 0.9375rem;
    font-weight: 600;
    text-decoration: none;
  }
  .resource-list a > svg { color: var(--muted); }
  .resource-list a:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .resource-list a:is(:hover, :focus-visible) .resource-name,
  .move-link:is(:hover, :focus-visible) .move-name { text-decoration: underline; text-underline-offset: 0.2em; }
  .resource-name, .move-name { min-width: 0; overflow-wrap: anywhere; line-height: 1.3; }
  .resource-icon { display: grid; place-items: center; }
  .table-scroll {
    --move-name-width: 11rem;
    position: relative;
    max-width: 100%;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    isolation: isolate;
  }
  .move-list {
    width: 100%;
    min-width: calc(var(--move-name-width) + 32rem);
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 0.875rem;
  }
  .move-type-column { width: 7rem; }
  .move-category-column { width: 9.5rem; }
  .move-power-column { width: 6rem; }
  .move-accuracy-column { width: 6rem; }
  .move-pp-column { width: 3.5rem; }
  .move-list :is(th, td) { padding: 0.125rem 0.625rem; vertical-align: middle; }
  .move-list thead th {
    padding-block: 0;
    background: var(--surface-muted);
    color: var(--muted);
    font: 0.9375rem / 1.15 var(--font-display);
  }
  .sort-button {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 2.5rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .sort-mark {
    display: grid;
    place-items: center;
    width: 1rem;
    height: 1rem;
    font: 0.6875rem / 1 var(--font-body);
  }
  .move-list th[aria-sort], .sort-button:hover { color: var(--page-text); }
  .sort-label { display: inline-block; padding-block: 0.625rem; }
  .sort-button + .sort-label { display: none; }
  .move-list th[aria-sort] .sort-mark { background: var(--page-text); color: var(--surface); }
  .move-list th:first-child { position: sticky; inset-inline-start: 0; z-index: 1; border-inline-end: var(--border-width) solid var(--border); }
  .move-list th[scope="row"] { background: var(--surface); }
  .move-list tbody tr:last-child > * { border-block-end: 0; }
  .move-list tbody tr:focus-within > * { background: var(--accent-soft); }
  .move-link {
    display: grid;
    grid-template-columns: 1.875rem minmax(0, 1fr);
    align-items: center;
    gap: 0.375rem;
    min-height: 2.625rem;
    font-weight: 600;
    text-decoration: none;
  }
  .move-icon { display: grid; place-items: center; }
  .numeric { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .sorted { font-weight: 650; background: color-mix(in srgb, var(--surface-muted) 50%, transparent); }
  .missing { color: var(--muted); }
  .damage-class { display: inline-flex; align-items: center; gap: 0.35rem; vertical-align: middle; }
  @media (hover: hover) {
    .move-list tbody tr:hover > * { background: var(--accent-soft); }
  }
  @media (max-width: 46rem) {
    .query-field { flex-basis: 100%; }
    .filter-field:not(.query-field) { flex: 1 1 8rem; }
    .mobile-sort {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.25rem 0.5rem;
      margin-block-end: 0.5rem;
    }
    .mobile-sort select { flex: 1 1 10rem; width: auto; }
    .sort-button { display: none; }
    .sort-button + .sort-label { display: inline-block; }
    .table-scroll { --move-name-width: 8.5rem; }
    .move-link { grid-template-columns: minmax(0, 1fr); }
    .move-icon { display: none; }
  }
</style>
