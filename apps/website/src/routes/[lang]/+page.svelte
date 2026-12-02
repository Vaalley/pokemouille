<script lang="ts">
  import { onMount, tick } from "svelte";
  import { pushState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import { SPECIES_CLASSES, type CatalogueSpecies } from "#lib/data/catalogue.ts";
  import { pokemonHref } from "#lib/data/context.ts";
  import {
    HOME_SORTS,
    HOME_STAT_SORTS,
    defaultHomeOrder,
    filterHomeSpecies,
    hasHomeFilterParams,
    homeFiltersUrl,
    parseWholeNumber,
    prepareHomeSpecies,
    readHomeDisplay,
    readHomeFilters,
    sortHomeSpecies,
    type HomeDisplay,
    type HomeFilters,
    type HomeSort,
  } from "#lib/data/home-filters.ts";
  import { t as home } from "#lib/i18n/home.ts";
  import { t as dex } from "#lib/i18n/regional-dex.ts";
  import { regionalDexChoices, resolveDexSelection, speciesDexNumber } from "#lib/data/regional-dex.ts";
  import { t } from "#lib/i18n/messages.ts";
  import type { LocalizedText } from "../../../../../packages/pokemon-data/src/index.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let mounted = $state(false);
  const selectedVersion = getSelectedVersion();
  const id = $props.id();

  onMount(() => { mounted = true; });

  // Kit 3 keeps shallow history in page.shallow without replacing page.url.
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  // Prerendering cannot know a visitor's query. Do not briefly show unfiltered
  // results for a shared filtered URL, or read searchParams during prerendering.
  const searchParams = $derived(
    mounted ? new URL(currentUrl.href).searchParams : new URLSearchParams(),
  );
  const filters = $derived(readHomeFilters(searchParams, data.catalogue));
  const display = $derived(readHomeDisplay(searchParams));
  const orderLabel = $derived(`${home(data.lang, "order")}: ${home(data.lang, display.order === "asc" ? "ascending" : "descending")}`);
  const prepared = $derived(prepareHomeSpecies(data.catalogue.species));
  const version = $derived(selectedVersion());
  const dexes = $derived(regionalDexChoices(data.catalogue, version));
  const dexSelection = $derived(resolveDexSelection(filters.dex, data.catalogue, version));
  const dexId = $derived(dexSelection.status === "regional" || dexSelection.status === "national" ? dexSelection.id : null);
  const dexName = $derived(dexSelection.status === "regional" ? dexSelection.dex.name.text
    : dex(data.lang, dexSelection.status === "national" ? "national" : "selector"));
  const invalidDexName = $derived(dexSelection.status === "invalid"
    ? dexSelection.dex?.name.text ?? dex(data.lang, "unknownDex", { id: dexSelection.requested })
    : "");
  const species = $derived(dexId === null ? [] : sortHomeSpecies(
    filterHomeSpecies(prepared, filters, dexId), display, data.lang, dexId,
  ));
  const pageSize = 48;
  const pageCount = $derived(Math.ceil(species.length / pageSize));
  const resultPage = $derived(Math.min(Math.max(1, parseWholeNumber(searchParams.get("page")) ?? 1), pageCount || 1));
  const offset = $derived((resultPage - 1) * pageSize);
  const visibleSpecies = $derived(species.length > pageSize ? species.slice(offset, offset + pageSize) : species);
  let resultsStart: HTMLElement;
  const typesById = $derived(new Map(data.catalogue.types.map((type) => [type.id, type])));

  const activeFilters = $derived.by(() => {
    const active: { key: keyof HomeFilters; label: string; value: string | LocalizedText }[] = [];
    if (filters.q) active.push({ key: "q", label: home(data.lang, "query"), value: filters.q });
    if (filters.dex !== null) active.push({ key: "dex", label: dex(data.lang, "selector"), value: dexSelection.status === "regional" ? dexSelection.dex.name : invalidDexName || filters.dex });
    const type = typesById.get(filters.type ?? -1);
    if (type) active.push({ key: "type", label: home(data.lang, "type"), value: type.name });
    if (filters.generation !== null) active.push({ key: "generation", label: home(data.lang, "generation"), value: String(filters.generation) });
    const ability = data.catalogue.abilities.find((entry) => entry.id === filters.ability);
    if (ability) active.push({ key: "ability", label: home(data.lang, "ability"), value: ability.name });
    if (filters.classification !== null) active.push({ key: "classification", label: home(data.lang, "classification"), value: home(data.lang, filters.classification) });
    if (filters.minTotal !== null) active.push({ key: "minTotal", label: home(data.lang, "minTotal"), value: String(filters.minTotal) });
    if (filters.maxTotal !== null) active.push({ key: "maxTotal", label: home(data.lang, "maxTotal"), value: String(filters.maxTotal) });
    return active;
  });
  const advancedCount = $derived(activeFilters.filter(({ key }) => key !== "q" && key !== "dex" && key !== "type").length);

  async function removeFilter(key: keyof HomeFilters, button: HTMLButtonElement) {
    const item = button.closest("li");
    const next = item?.nextElementSibling?.querySelector("button")
      ?? item?.previousElementSibling?.querySelector("button");
    update({ [key]: key === "q" ? "" : null });
    await tick();
    (next ?? document.getElementById(`${id}-advanced-toggle`))?.focus();
  }

  function update(changes: Partial<HomeFilters>, displayChanges: Partial<HomeDisplay> = {}) {
    const url = homeFiltersUrl(currentUrl, { ...filters, ...changes }, { ...display, ...displayChanges });
    if (Object.keys(changes).length || displayChanges.sort !== undefined || displayChanges.order !== undefined)
      url.searchParams.delete("page");
    if (version) url.searchParams.set("version", version);
    // Shallow history: no loader request, no lost focus, and Back/Forward restores
    // controls and results from the same URL rather than a second local state.
    if (url.href !== currentUrl.href) pushState(url, page.state);
  }

  async function turnPage(next: number, returnToResults = false) {
    if (next < 1 || next > pageCount || next === resultPage) return;
    const url = new URL(currentUrl.href);
    if (next === 1) url.searchParams.delete("page");
    else url.searchParams.set("page", String(next));
    if (version) url.searchParams.set("version", version);
    pushState(url, page.state);
    if (returnToResults) {
      await tick();
      resultsStart?.focus();
    }
  }

  /** The active column flips direction; another column starts from its natural order. */
  function sortBy(sort: HomeSort) {
    const order = sort !== display.sort ? defaultHomeOrder(sort) : display.order === "asc" ? "desc" : "asc";
    update({}, { sort, order });
  }

  function sortLabel(sort: HomeSort): string | LocalizedText {
    if (sort === "number") return dexId === 1 ? home(data.lang, "sortNumber") : dex(data.lang, "sortNumber");
    if (sort === "name") return home(data.lang, "sortName");
    return data.catalogue.statNames[HOME_STAT_SORTS.indexOf(sort)] ?? home(data.lang, "total");
  }

  function optionLang(label: string | LocalizedText) {
    return typeof label !== "string" && label.fallback && label.sourceLanguageId === 9 ? "en" : undefined;
  }

  function speciesHref(speciesId: number) {
    return version
      ? resolve(pokemonHref(data.lang, speciesId, { version, form: null }).slice(1) as PathnameWithSearchOrHash)
      : resolve(`${data.lang}/pokemon/${speciesId}/`);
  }
</script>

<svelte:head>
  <title>{dexName} | {t(data.lang, "site.name")}</title>
</svelte:head>

<header class="page-masthead">
  <h1>{dexName}</h1>
  <p>{home(data.lang, "intro")}</p>
</header>

<form class="catalogue-filters page-panel" onsubmit={(event) => event.preventDefault()} aria-label={home(data.lang, "filters")}>
  <div class="primary-filters">
  <div class="filter-field">
    <label for="{id}-query">{home(data.lang, "query")}</label>
    <input
      id="{id}-query"
      type="search"
      name="q"
      value={filters.q}
      placeholder={home(data.lang, "placeholder")}
      disabled={!mounted}
      oninput={(event) => update({ q: event.currentTarget.value })}
    />
  </div>
  <div class="filter-field">
    <label for="{id}-dex">{dex(data.lang, "selector")}</label>
    <select id="{id}-dex" name="dex"
      value={dexId ?? filters.dex ?? 1} disabled={!mounted || !version}
      aria-invalid={dexSelection.status === "invalid" ? "true" : undefined}
      aria-describedby={dexSelection.status === "invalid" ? `${id}-dex-error` : undefined}
      onchange={(event) => update({ dex: event.currentTarget.value === "1" ? null : event.currentTarget.value })}>
      <option value={1}>{dex(data.lang, "national")}</option>
      {#if dexSelection.status === "invalid"}
        <option value={dexSelection.requested}>{dex(data.lang, "invalidOption", { dex: invalidDexName })}</option>
      {/if}
      {#each dexes as entry (entry.id)}
        <option value={entry.id} lang={optionLang(entry.name)}>{entry.name.text}</option>
      {/each}
    </select>
  </div>
  <div class="filter-field">
    <label for="{id}-type">{home(data.lang, "type")}</label>
    <select id="{id}-type" name="type" value={filters.type ?? ""} disabled={!mounted}
      onchange={(event) => update({ type: parseWholeNumber(event.currentTarget.value) })}>
      <option value="">{home(data.lang, "allTypes")}</option>
      {#each data.catalogue.types as type (type.id)}
        <option value={type.id} lang={optionLang(type.name)}>{type.name.text}</option>
      {/each}
    </select>
  </div>
  </div>
  <details class="advanced-filters">
    <summary id="{id}-advanced-toggle">
      <span>{home(data.lang, "advancedFilters")}</span>
      {#if advancedCount > 0}<span class="filter-count" aria-label={home(data.lang, "activeCount", { count: advancedCount })}>{advancedCount}</span>{/if}
    </summary>
    <div class="advanced-fields">
  <div class="filter-field">
    <label for="{id}-generation">{home(data.lang, "generation")}</label>
    <select id="{id}-generation" name="generation" value={filters.generation ?? ""} disabled={!mounted}
      onchange={(event) => update({ generation: parseWholeNumber(event.currentTarget.value) })}>
      <option value="">{home(data.lang, "allGenerations")}</option>
      {#each data.catalogue.generations as generation (generation)}
        <option value={generation}>{home(data.lang, "generationNumber", { number: generation })}</option>
      {/each}
    </select>
  </div>
  <div class="filter-field">
    <label for="{id}-ability">{home(data.lang, "ability")}</label>
    <select id="{id}-ability" name="ability" value={filters.ability ?? ""} disabled={!mounted}
      onchange={(event) => update({ ability: parseWholeNumber(event.currentTarget.value) })}>
      <option value="">{home(data.lang, "allAbilities")}</option>
      {#each data.catalogue.abilities as ability (ability.id)}
        <option value={ability.id} lang={optionLang(ability.name)}>{ability.name.text}</option>
      {/each}
    </select>
  </div>
  <div class="filter-field">
    <label for="{id}-class">{home(data.lang, "classification")}</label>
    <select id="{id}-class" name="class" value={filters.classification ?? ""} disabled={!mounted}
      onchange={(event) => update({ classification: SPECIES_CLASSES.find((value) => value === event.currentTarget.value) ?? null })}>
      <option value="">{home(data.lang, "allClasses")}</option>
      {#each SPECIES_CLASSES as classification (classification)}
        <option value={classification}>{home(data.lang, classification)}</option>
      {/each}
    </select>
  </div>
  <div class="filter-field">
    <label for="{id}-min-total">{home(data.lang, "minTotal")}</label>
    <input id="{id}-min-total" type="number" name="minTotal" min="0" step="1" inputmode="numeric"
      value={filters.minTotal ?? ""} disabled={!mounted}
      oninput={(event) => update({ minTotal: parseWholeNumber(event.currentTarget.value) })} />
  </div>
  <div class="filter-field">
    <label for="{id}-max-total">{home(data.lang, "maxTotal")}</label>
    <input id="{id}-max-total" type="number" name="maxTotal" min="0" step="1" inputmode="numeric"
      value={filters.maxTotal ?? ""} disabled={!mounted}
      oninput={(event) => update({ maxTotal: parseWholeNumber(event.currentTarget.value) })} />
  </div>
    </div>
  </details>
</form>
<div class="results-toolbar page-toolbar" role="group" aria-label={home(data.lang, "resultsOptions")} tabindex="-1" bind:this={resultsStart}>
  <div class="results-summary">
  {#if mounted && (dexSelection.status === "national" || dexSelection.status === "regional")}
    <div class="result-position">
      <p class="result-count" role="status" aria-live="polite" aria-atomic="true">
        {pageCount > 1
          ? home(data.lang, "resultRange", { first: offset + 1, last: offset + visibleSpecies.length, count: species.length })
          : home(data.lang, "count", { filtered: species.length, total: data.catalogue.species.length })}
      </p>
      {#if pageCount > 1}
        <label class="page-picker">
          <span class="visually-hidden">{home(data.lang, "pagination")}</span>
          <select value={resultPage} onchange={(event) => void turnPage(Number(event.currentTarget.value))}>
            {#each { length: pageCount } as _, index (index)}
              <option value={index + 1}>{home(data.lang, "pageLabel", { page: index + 1, total: pageCount })}</option>
            {/each}
          </select>
        </label>
      {/if}
    </div>
  {/if}
  {#if hasHomeFilterParams(searchParams)}
  <div class="active-filter-bar">
    {#if activeFilters.length > 0}
      <ul class="active-filters" aria-label={home(data.lang, "activeFilters")}>
        {#each activeFilters as filter (filter.key)}
          <li>
            <button type="button" class="filter-chip"
              aria-label={home(data.lang, "removeFilter", { filter: `${filter.label}: ${typeof filter.value === "string" ? filter.value : filter.value.text}` })}
              onclick={(event) => removeFilter(filter.key, event.currentTarget)}>
              <span>{filter.label}: {#if typeof filter.value === "string"}{filter.value}{:else}<Localized text={filter.value} />{/if}</span>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  <button type="button" disabled={!mounted || !hasHomeFilterParams(searchParams)}
    onclick={async () => {
      update({ q: "", type: null, generation: null, ability: null, classification: null, minTotal: null, maxTotal: null, dex: null });
      await tick();
      document.getElementById(`${id}-query`)?.focus();
    }}>{home(data.lang, "reset")}</button>
  </div>
  {/if}
  </div>
  <div class="toolbar-fields">
  <div class="view-switch" role="group" aria-label={home(data.lang, "view")}>
    {#each ["list", "table"] as view (view)}
      <button class="page-action" type="button" disabled={!mounted} aria-pressed={display.view === view}
        onclick={() => update({}, { view: view === "table" ? "table" : "list" })}>
        {home(data.lang, view === "list" ? "viewList" : "viewTable")}
      </button>
    {/each}
  </div>
  <div class="filter-field">
    <label for="{id}-sort">{home(data.lang, "sort")}</label>
    <select id="{id}-sort" name="sort" value={display.sort} disabled={!mounted}
      onchange={(event) => {
        const sort = readHomeDisplay(new URLSearchParams({ sort: event.currentTarget.value })).sort;
        update({}, { sort, order: defaultHomeOrder(sort) });
      }}>
      {#each HOME_SORTS as sort (sort)}
        {@const label = sort === "number" ? home(data.lang, "sortNumberShort") : sortLabel(sort)}
        <option value={sort} lang={optionLang(label)}>{typeof label === "string" ? label : label.text}</option>
      {/each}
    </select>
  </div>
  <button class="page-action order-switch" type="button" disabled={!mounted} aria-label={orderLabel} title={orderLabel}
    onclick={() => sortBy(display.sort)}>{display.order === "asc" ? "↑" : "↓"}</button>
  </div>
</div>

{#snippet speciesList(entries: CatalogueSpecies[], label: string)}
  <ol class="pokemon-cards" role="list" aria-label={label}>
    {#each entries as entry (entry.id)}
      <li>
        <a class="pokemon-card" href={speciesHref(entry.id)}>
          <span class="pokemon-card-icon"><PokemonIcon speciesId={entry.id} /></span>
          <span class="pokemon-card-name">{entry.name}</span>
          <span class="species-number">
            {#if dexId !== null && dexId !== 1}
              <span>{dex(data.lang, "regionalNumber")} {speciesDexNumber(entry, dexId)}</span>
              <span>{dex(data.lang, "nationalNumber")} {String(entry.id).padStart(4, "0")}</span>
            {:else}
              {t(data.lang, "home.number", { number: String(entry.id).padStart(4, "0") })}
            {/if}
          </span>
          <span class="pokemon-card-types">
            {#each entry.typeIds as typeId (typeId)}
              {@const type = typesById.get(typeId)}
              {#if type}<TypeBadge typeId={type.id} name={type.name} linked={false} />{/if}
            {/each}
          </span>
        </a>
      </li>
    {/each}
  </ol>
{/snippet}

{#snippet sortHeader(sort: HomeSort, label: string | LocalizedText)}
  {@const current = display.sort === sort}
  <th scope="col" class:numeric={sort !== "name"}
    aria-sort={current ? (display.order === "asc" ? "ascending" : "descending") : undefined}>
    <button type="button" class="sort-button" onclick={() => sortBy(sort)}>
      {#if typeof label === "string"}{label}{:else}<Localized text={label} />{/if}
      <span class="sort-indicator" aria-hidden="true">{current ? (display.order === "asc" ? "▲" : "▼") : "↕"}</span>
    </button>
  </th>
{/snippet}

{#snippet speciesTable(entries: CatalogueSpecies[])}
  <div class="table-scroll" role="region" aria-labelledby="{id}-caption" use:scrollable>
    <table class="species-table">
      <caption id="{id}-caption">{dex(data.lang, "table", { dex: dexName })}</caption>
      <thead>
        <tr>
          {@render sortHeader("name", home(data.lang, "name"))}
          {@render sortHeader("number", dex(data.lang, dexId === 1 ? "nationalNumber" : "regionalNumber"))}
          {#if dexId !== null && dexId !== 1}<th scope="col" class="numeric">{dex(data.lang, "nationalNumber")}</th>{/if}
          <th scope="col">{home(data.lang, "types")}</th>
          {#each HOME_STAT_SORTS as sort (sort)}
            {@render sortHeader(sort, sortLabel(sort))}
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each entries as entry (entry.id)}
          <tr>
            <th scope="row"><a href={speciesHref(entry.id)}><PokemonIcon speciesId={entry.id} /><span>{entry.name}</span></a></th>
            <td class="numeric">{String(speciesDexNumber(entry, dexId ?? 1)).padStart(dexId === 1 ? 4 : 3, "0")}</td>
            {#if dexId !== null && dexId !== 1}<td class="numeric">{String(entry.id).padStart(4, "0")}</td>{/if}
            <td>
              <span class="types">
                {#each entry.typeIds as typeId (typeId)}
                  {@const type = typesById.get(typeId)}
                  {#if type}<TypeBadge typeId={type.id} name={type.name} />{/if}
                {/each}
              </span>
            </td>
            {#if entry.stats}
              {#each entry.stats as value, index (index)}
                <td class="numeric">{value}</td>
              {/each}
            {:else}
              <td colspan={HOME_STAT_SORTS.length}>{home(data.lang, "unknown")}</td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#if !mounted}
  <p class="catalogue-state" role="status">{home(data.lang, "loading")}</p>
  <noscript>
    <p>{home(data.lang, "javascript")}</p>
    {@render speciesList(data.catalogue.species, t(data.lang, "home.listLabel"))}
  </noscript>
{:else if dexSelection.status === "waiting"}
  <p class="catalogue-state" role="status">{dex(data.lang, "loading")}</p>
{:else if dexSelection.status === "invalid"}
  <div class="catalogue-state">
    <p id="{id}-dex-error" role="alert">{dex(data.lang, "invalid", { dex: invalidDexName })}</p>
    <button type="button" onclick={() => update({ dex: null })}>{dex(data.lang, "reset")}</button>
  </div>
{:else}
  {#if species.length === 0}
    <p class="catalogue-state" role="status">{home(data.lang, "empty")}</p>
  {:else}
    {#if display.view === "table"}
      {@render speciesTable(visibleSpecies)}
    {:else}
      {@const sort = sortLabel(display.sort)}
      {@render speciesList(visibleSpecies, display.sort === "number" && display.order === "asc"
        ? dex(data.lang, "list", { dex: dexName })
        : home(data.lang, "sortedList", {
          sort: typeof sort === "string" ? sort : sort.text,
          order: home(data.lang, display.order === "asc" ? "ascending" : "descending"),
        }))}
    {/if}
    {#if pageCount > 1}
      <nav class="pagination" aria-label={home(data.lang, "pagination")}>
        <button class="page-action" type="button" disabled={resultPage === 1}
          onclick={() => void turnPage(resultPage - 1, true)}>{home(data.lang, "previousPage")}</button>
        <span class="page-meta">{home(data.lang, "pageLabel", { page: resultPage, total: pageCount })}</span>
        <button class="page-action" type="button" disabled={resultPage === pageCount}
          onclick={() => void turnPage(resultPage + 1, true)}>{home(data.lang, "nextPage")}</button>
      </nav>
    {/if}
  {/if}
{/if}

<details class="page-disclosure">
  <summary>{home(data.lang, "dataNotes")}</summary>
  <p>{home(data.lang, "scope")}</p>
  <p>{home(data.lang, "currentScope")}</p>
  <p>{dex(data.lang, "scope")}</p>
  {#if mounted && version && dexes.length === 0}<p>{dex(data.lang, "noMapped")}</p>{/if}
</details>

<style>
  .catalogue-filters { display: grid; padding: var(--data-padding); }
  .primary-filters { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr); gap: 0.625rem; align-items: end; }
  .filter-field { min-width: 0; align-content: end; }
  .filter-field label { line-height: 1.4; overflow-wrap: anywhere; }
  .advanced-filters { min-width: 0; margin-block-start: 0.75rem; border-block-start: var(--border-width) solid var(--border); }
  .advanced-filters > summary { display: flex; align-items: center; gap: 0.5rem; min-height: 2.5rem; padding: 0.25rem 0.375rem; cursor: pointer; list-style: none; }
  .advanced-filters > summary::-webkit-details-marker { display: none; }
  .advanced-filters > summary::after { content: ""; width: 0.45rem; height: 0.45rem; margin-inline: auto 0.25rem; border-inline-end: var(--border-width) solid currentColor; border-block-end: var(--border-width) solid currentColor; transform: translateY(-0.125rem) rotate(45deg); }
  .advanced-filters[open] > summary::after { transform: translateY(0.125rem) rotate(225deg); }
  .filter-field label { font-size: var(--data-label-size); font-weight: 600; }
  .advanced-filters > summary { font: 1rem / 1.25 var(--font-display); }
  .filter-count { min-width: 1.5rem; padding: 0.125rem 0.375rem; border-radius: var(--radius-control); background: var(--accent-soft); color: var(--accent); text-align: center; font-size: var(--data-label-size); font-weight: 600; font-variant-numeric: tabular-nums; }
  .advanced-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 1rem; margin-block: 0.75rem 1rem; }
  .catalogue-filters :is(input, select), .toolbar-fields select, .page-picker select { min-width: 0; width: 100%; min-height: 2.5rem; padding: 0.375rem 0.5rem; }
  .catalogue-filters :is(input, select):disabled, .toolbar-fields select:disabled { background: var(--surface-muted); color: var(--muted); cursor: not-allowed; }
  .results-summary { flex: 1 1 15rem; min-width: 0; display: grid; gap: 0.5rem; }
  .active-filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem 0.5rem; }
  .active-filters { display: flex; flex-wrap: wrap; gap: 0.375rem; margin: 0; padding: 0; list-style: none; min-width: 0; }
  .active-filters li { min-width: 0; max-width: 100%; }
  .active-filter-bar button { min-height: 2.75rem; padding: 0.375rem 0.625rem; border: var(--border-width) solid var(--border); border-radius: var(--radius-control); background: var(--surface); color: var(--page-text); font: inherit; font-size: var(--data-label-size); cursor: pointer; }
  .active-filter-bar > button { border-color: transparent; background: transparent; color: var(--link); text-decoration: underline; text-underline-offset: 0.2em; }
  .active-filter-bar button:hover { border-color: var(--accent); }
  .filter-chip { display: flex; align-items: center; gap: 0.75rem; max-width: 100%; text-align: start; overflow-wrap: anywhere; }
  .filter-chip > span:first-child { min-width: 0; }
  .filter-chip > span:last-child { color: var(--accent); font-size: 1.25rem; line-height: 1; }
  .results-toolbar { margin-block: 0.875rem 0.625rem; }
  .result-position { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem 0.75rem; }
  .results-toolbar .result-count { margin: 0; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  .page-picker select { font-size: 0.875rem; }
  .toolbar-fields { display: grid; grid-template-columns: auto minmax(0, 9.5rem) auto; align-items: end; gap: 0.5rem; }
  .toolbar-fields select { font-size: 0.875rem; }
  .view-switch { display: flex; flex: 0 0 auto; gap: 0.25rem; }
  .view-switch .page-action[aria-pressed="true"] { text-decoration: underline; text-underline-offset: 0.2em; }
  .order-switch { min-width: 2.5rem; font-family: var(--font-body); }
  .pagination { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.375rem; margin-block: 1rem; }
  .pokemon-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
  @media (max-width: 40rem) {
    .primary-filters { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
    .primary-filters > :first-child { grid-column: 1 / -1; }
    .results-summary, .toolbar-fields { flex-basis: 100%; }
    .toolbar-fields { grid-template-columns: auto minmax(0, 1fr) auto; }
    .pokemon-cards { grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr)); }
  }
  .pokemon-cards > li { min-width: 0; }
  .pokemon-cards .pokemon-card {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-items: start;
    gap: 0.25rem 0.5rem;
    height: 100%;
    padding: 0.5rem 0.625rem;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface);
    color: var(--page-text);
    text-decoration: none;
  }
  .pokemon-card-icon {
    display: grid;
    place-items: center;
    grid-row: 1 / 3;
    align-self: start;
    width: 2rem;
    height: 2.25rem;
  }
  .pokemon-cards .species-number {
    display: flex;
    flex-wrap: wrap;
    gap: 0.125rem 0.5rem;
    color: var(--muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.4;
  }
  .pokemon-card-name { min-width: 0; font: 1.0625rem / 1.2 var(--font-display); overflow-wrap: anywhere; }
  .pokemon-cards .pokemon-card > .pokemon-card-types { grid-column: 2; display: flex; flex-wrap: wrap; gap: 0.125rem 0.5rem; min-width: 0; }
  .pokemon-card-types :global(.type-badge) { border: 0; padding: 0; background: transparent; gap: 0.25rem; font-size: 0.75rem; }
  .pokemon-card-types :global(.type-badge img) { width: 14px; height: 14px; flex-basis: 14px; }
  .pokemon-card:is(:hover, :focus-visible) { border-color: var(--accent); background: var(--accent-soft); }
  .pokemon-card:is(:hover, :focus-visible) .pokemon-card-name { text-decoration: underline; text-underline-offset: 0.2em; }
  .catalogue-state { margin-block: 1rem 0; padding-block: 1.5rem; border-block: var(--border-width) solid var(--border); color: var(--muted); line-height: 1.6; overflow-wrap: anywhere; }
  .catalogue-state p { max-width: 65ch; margin-block: 0 0.75rem; }
  .catalogue-state button { min-height: 2.75rem; padding: 0.5rem 0.75rem; }
  .table-scroll { min-width: 0; max-width: 100%; overflow-x: auto; overscroll-behavior-inline: contain; border: var(--border-width) solid var(--border); border-radius: var(--radius-panel); background: var(--surface); }
  .table-scroll:focus-visible { outline-offset: 3px; }
  .species-table { width: 100%; min-width: 62rem; border-collapse: separate; border-spacing: 0; }
  .species-table caption { padding: 0.75rem; border-block-end: var(--border-width) solid var(--border); color: var(--muted); }
  .species-table :is(th, td) { padding: 0.5rem 0.75rem; vertical-align: middle; border-block-end: var(--border-width) solid var(--border); }
  .species-table th[scope="row"] { width: 10.5rem; min-width: 10.5rem; font-weight: 600; overflow-wrap: anywhere; }
  .species-table th[scope="row"] a { display: flex; align-items: center; gap: 0.375rem; min-height: 2rem; line-height: 1.4; }
  .species-table thead th { background: var(--surface-muted); font-size: var(--data-label-size); line-height: 1.4; }
  .species-table .numeric { text-align: end; font-variant-numeric: tabular-nums; }
  .species-table td.numeric { white-space: nowrap; }
  .species-table tbody tr:is(:hover, :focus-within) > * { background: var(--accent-soft); }
  .species-table tbody tr:last-child > * { border-block-end: 0; }
  @media (max-width: 40rem) {
    .species-table tr > :first-child { position: sticky; inset-inline-start: 0; z-index: 1; border-inline-end: var(--border-width) solid var(--border); }
    .species-table tbody tr:not(:hover, :focus-within) > :first-child { background: var(--surface); }
  }
  .sort-button {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.375rem;
    width: 100%;
    min-height: 2.75rem;
    padding: 0.25rem 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: inherit;
    cursor: pointer;
  }
  .numeric .sort-button { justify-content: flex-end; }
  .sort-button:is(:hover, :focus-visible) { color: var(--accent); }
  .sort-button:focus-visible { outline-offset: 2px; }
  .sort-indicator { flex: 0 0 auto; min-width: 1ch; color: var(--muted); font-size: 0.75em; }
  th[aria-sort] .sort-indicator { color: var(--accent); }
  .types { display: flex; flex-wrap: wrap; gap: 0.25rem; min-width: 8rem; }
</style>
