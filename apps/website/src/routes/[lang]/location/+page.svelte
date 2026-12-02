<script lang="ts">
  import { onMount, tick } from "svelte";
  import { pushState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import ItemIcon from "#lib/components/ItemIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import {
    filterLocations,
    groupLocationsByRegion,
    locationFilterUrl,
    prepareLocations,
  } from "#lib/data/location-encounters.ts";
  import { t as encounters } from "#lib/i18n/encounters.ts";
  import { t } from "#lib/i18n/locations.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const lang = $derived(data.lang);
  const catalogue = $derived(data.catalogue);
  let mounted = $state(false);
  let searchInput = $state<HTMLInputElement>();
  const id = $props.id();
  const selectedVersion = getSelectedVersion();
  onMount(() => {
    mounted = true;
    const hash = window.location.hash;
    if (/^#region-(?:\d+|none)$/.test(hash)) {
      void tick().then(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    }
  });
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  // Prerendered HTML cannot know query parameters: hydrate before showing results.
  const q = $derived(mounted ? (new URL(currentUrl.href).searchParams.get("q") ?? "") : "");
  const prepared = $derived(prepareLocations(catalogue.locations));
  const filtered = $derived(q ? filterLocations(prepared, q) : catalogue.locations);
  const groups = $derived(groupLocationsByRegion(filtered, catalogue.regions));
  const version = $derived(selectedVersion());

  function update(next: string) {
    const url = locationFilterUrl(currentUrl, next);
    if (url.href !== currentUrl.href) pushState(url, page.state);
  }

  function reset() {
    update("");
    searchInput?.focus();
  }
</script>

<svelte:head>
  <title>{t(lang, "list.metaTitle")}</title>
  <meta name="description" content={t(lang, "list.intro")} />
</svelte:head>

<header class="page-masthead">
  <h1 class="directory-title"><ItemIcon identifier="town-map" /> <span>{t(lang, "list.title")}</span></h1>
  <p>{t(lang, "list.intro")}</p>
</header>
<div class="page-panel directory-overview">
  <form class="page-toolbar" role="search" aria-label={t(lang, "list.filters")} onsubmit={(event) => event.preventDefault()}>
    <div class="query-field">
      <label class="page-meta" for="{id}-query">{t(lang, "list.query")}</label>
      <input
        id="{id}-query"
        bind:this={searchInput}
        type="search"
        name="q"
        value={q}
        placeholder={t(lang, "list.placeholder")}
        aria-describedby="{id}-search-help"
        disabled={!mounted}
        oninput={(event) => update(event.currentTarget.value)}
      />
    </div>
    <button class="page-action" type="button" disabled={!mounted || !q} onclick={reset}>{t(lang, "list.reset")}</button>
  </form>
  <p class="page-meta search-help" id="{id}-search-help">{t(lang, "list.searchHint")}</p>
  <details class="page-disclosure">
    <summary>{encounters(lang, "about")}</summary>
    <p>{t(lang, "list.scope")}</p>
  </details>
</div>

{#snippet regionName(group: (typeof groups)[number])}
  {#if group.region}
    <Localized text={group.region.name} />
  {:else}
    {group.regionId ?? t(lang, "noRegion")}
  {/if}
{/snippet}

{#snippet regions()}
  {#if groups.length > 1}
    <nav class="region-jumps" aria-label={t(lang, "region")}>
      <span class="page-meta">{t(lang, "region")}</span>
      <ul role="list">
        {#each groups as group (group.regionId)}
          <li><a href={`#region-${group.regionId ?? "none"}`}>{@render regionName(group)}</a></li>
        {/each}
      </ul>
    </nav>
  {/if}
  {#each groups as group (group.regionId)}
    {@const headingId = `region-${group.regionId ?? "none"}`}
    <section class="page-panel region" aria-labelledby={headingId}>
      <header class="region-heading">
        <h2 id={headingId} tabindex="-1">{@render regionName(group)}</h2>
        <p class="page-meta">{t(lang, "list.regionCount", { count: group.locations.length })}</p>
        {#if group.regionId === null}<p class="page-meta region-note">{t(lang, "noRegionNote")}</p>{/if}
      </header>
      <ul class="location-list" role="list">
        {#each group.locations as location (location.id)}
          {@const href = `${lang}/location/${location.id}/${version ? `?version=${encodeURIComponent(version)}` : ""}`}
          <li>
            <a href={resolve(href as PathnameWithSearchOrHash)}>
              <span><Localized text={location.name} /></span><span class="location-arrow" aria-hidden="true">→</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {:else}
    <div class="page-panel empty-state">
      <h2>{t(lang, "list.empty")}</h2>
      {#if q}<p class="page-meta">{t(lang, "list.emptyHint")}</p>{/if}
    </div>
  {/each}
{/snippet}

{#if !mounted}
  <p class="page-meta filter-status" role="status">{t(lang, "list.loading")}</p>
  <noscript>
    <p class="page-meta">{t(lang, "list.javascript")}</p>
    <p class="page-meta">{t(lang, "list.count", { filtered: catalogue.locations.length, total: catalogue.locations.length })}</p>
    {@render regions()}
  </noscript>
{:else}
  <p class="page-meta filter-status" role="status" aria-live="polite" aria-atomic="true">
    <strong>{t(lang, "list.count", { filtered: filtered.length, total: catalogue.locations.length })}</strong>
    {#if q}<span class="active-query">{t(lang, "list.activeQuery", { query: q })}</span>{/if}
  </p>
  {@render regions()}
{/if}

<style>
  .directory-title { display: flex; align-items: center; gap: 0.625rem; }
  .directory-overview { padding: var(--data-padding); }
  .query-field { display: grid; flex: 1 1 15rem; min-width: 0; max-width: 32rem; gap: 0.25rem; }
  .query-field input { width: 100%; min-height: 2.5rem; padding: 0.375rem 0.625rem; }
  .search-help { margin: 0.5rem 0 0; }
  .directory-overview details p { margin: 0; }
  .filter-status { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; margin-block: 0.75rem; overflow-wrap: anywhere; }
  .filter-status strong { color: var(--page-text); font-weight: 600; font-variant-numeric: tabular-nums; }
  .active-query { min-width: 0; }
  .region-jumps { display: flex; flex-wrap: wrap; align-items: center; gap: 0.125rem 0.875rem; padding: 0 0.25rem; margin-block: 0.25rem 0.75rem; }
  .region-jumps ul { display: flex; flex-wrap: wrap; gap: 0 0.875rem; padding: 0; margin: 0; list-style: none; }
  .region-jumps a { display: inline-flex; align-items: center; gap: 0.25rem; min-height: 2.5rem; font: 1rem/1.2 var(--font-display); }
  .region + .region { margin-block-start: 1.25rem; }
  .region-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.25rem 0.75rem; padding: var(--data-padding); background: var(--surface-muted); }
  .region-heading h2 { margin: 0; font-size: 1.25rem; scroll-margin-block-start: 0.75rem; }
  .region-heading p { margin: 0; font-variant-numeric: tabular-nums; }
  .region-heading .region-note { flex-basis: 100%; }
  .location-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); padding: 0; margin: 0; list-style: none; }
  .location-list li { min-width: 0; border-block-start: var(--border-width) solid var(--border); }
  .location-list a:any-link { display: flex; justify-content: space-between; align-items: center; gap: 0.625rem; min-height: 2.75rem; height: 100%; padding: 0.375rem 0.75rem; color: var(--page-text); font-weight: 500; text-decoration: none; overflow-wrap: anywhere; }
  .location-list a:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .location-list a:is(:hover, :focus-visible) > :first-child { text-decoration: underline; }
  .location-arrow { flex: 0 0 auto; color: var(--muted); }
  .empty-state { padding: var(--data-padding); }
  .empty-state h2 { margin: 0; font-size: 1.25rem; }
  .empty-state p { margin-block: 0.375rem 0; }
  @media (scripting: none) {
    .directory-overview form, .search-help, .filter-status { display: none; }
  }
</style>
