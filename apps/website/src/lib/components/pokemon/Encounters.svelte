<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { Encounter, NamedResource, PokemonDetailVariety, PokemonReferences, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { groupEncounters, resolveEncounters } from "#lib/data/encounters.ts";
  import { getEncounters } from "#lib/data/loader.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/encounters.ts";
  import { t as pokemonT } from "#lib/i18n/pokemon.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    varieties,
    pokemon,
    version,
    references,
    game,
  }: {
    lang: Language;
    varieties: PokemonDetailVariety[];
    pokemon: Pick<ResolvedPokemon, "pokemonId" | "status">;
    version: string;
    references: Pick<PokemonReferences, "versions" | "encounterCoverage">;
    game: string;
  } = $props();

  const selection = $derived(resolveEncounters({ varieties, pokemon, version, references }));

  // The fragment target doesn't exist until the species data has loaded. Bring it
  // into view on direct navigation so the observer starts the selected game's request.
  onMount(() => {
    const hash = window.location.hash;
    if (hash === "#pokemon-encounters" || hash === "#encounters-heading") {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  });

  function whenNear(node: HTMLElement, load: () => void) {
    if (typeof IntersectionObserver === "undefined") return load();
    const observer = new IntersectionObserver((entries) => {
      if (node.isConnected && entries.some((entry) => entry.isIntersecting)) load();
    }, { rootMargin: "400px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }
  function name(resource: NamedResource) {
    return localize(resource.names, lang, resource.identifier);
  }
</script>

<section aria-labelledby="encounters-heading">
  <header>
    <h2 id="encounters-heading">{t(lang, "heading")}</h2>
    <span class="game">{game}</span>
  </header>
  {#if selection.status !== "rows"}
    <p class="empty">{t(lang, `state.${selection.status}`, { game })}</p>
  {:else}
    {const { pokemonId, versionId, expectedCount } = $derived(selection)}
    {#key `${pokemonId}:${versionId}:${expectedCount}`}
      {let request = $state.raw<Promise<Encounter[]> | null>(null)}
      {const load = () => { request = getEncounters(pokemonId, versionId, expectedCount); }}
      {#if !request}
        <p class="empty" {@attach (node) => whenNear(node, load)}>{t(lang, "rowCount", { count: expectedCount })}</p>
      {:else}
        {#await request}
          <p role="status" class="empty">{t(lang, "loading")}</p>
        {:then rows}
          {@render places(rows)}
        {:catch}
          <div class="empty">
            <p role="alert">{t(lang, "error", { game })}</p>
            <button type="button" onclick={load}>{pokemonT(lang, "state.retry")}</button>
          </div>
        {/await}
      {/if}
    {/key}

    {#snippet places(rows: Encounter[])}
      {#each groupEncounters(rows, versionId) as { location, groups, count }, index (location.id)}
        {const locationName = $derived(name(location))}
        <details class="place" open={index === 0}>
          <summary class="custom-marker">
            <span class="pixel-icon chevron" data-icon="chevron-right" aria-hidden="true"></span>
            <span class="location-name"><Localized text={locationName} /></span>
            <span class="count">{t(lang, "rowCount", { count })}</span>
          </summary>
          <div class="place-body">
            {#each groups as group (`${group.area.id}:${group.method.id}`)}
              {const area = $derived(name(group.area))}
              <table>
                <caption>
                  {#if area.text !== locationName.text}
                    <Localized text={area} /><span aria-hidden="true"> · </span>
                  {/if}
                  <Localized text={name(group.method)} />
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t(lang, "levels")}</th>
                    <th scope="col">{t(lang, "rarity")}</th>
                    <th scope="col">{t(lang, "conditions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {#each group.rows as row (row.id)}
                    <tr>
                      <td class="numeric">{row.minLevel === row.maxLevel ? row.minLevel : `${row.minLevel}–${row.maxLevel}`}</td>
                      <td class="numeric">{row.slot.rarity}%</td>
                      <td>
                        {#if row.conditions.length > 0}
                          <ul class="conditions" role="list">
                            {#each row.conditions as condition (condition.id)}
                              <li>
                                <span class="muted"><Localized text={name(condition.condition)} />:</span>
                                <Localized text={name(condition)} />
                                <small>({t(lang, condition.isDefault ? "default" : "nonDefault")})</small>
                              </li>
                            {/each}
                          </ul>
                        {:else}
                          <span class="muted">{t(lang, "noConditions")}</span>
                        {/if}
                        {#if row.sourceCounts.conditions > row.conditions.length}
                          <p class="muted">{t(lang, "incompleteConditions")}</p>
                        {/if}
                        <details class="source">
                          <summary>{row.slot.slot === null ? t(lang, "slotUnknown") : t(lang, "slotNumber", { slot: row.slot.slot })}</summary>
                          <span>{t(lang, "sourceSlot", { id: row.slot.id })} · {t(lang, "sourceRow", { id: row.id })}</span>
                        </details>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/each}
            <a class="location-link" href={resolve(`${lang}/location/${location.id}/?version=${encodeURIComponent(version)}` as PathnameWithSearchOrHash)}>{t(lang, "viewLocation")}</a>
          </div>
        </details>
      {/each}
    {/snippet}
  {/if}
</section>

<style>
  section {
    container: encounters / inline-size;
    border: var(--border-width) solid var(--border-strong);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    padding: var(--data-padding);
  }
  h2 { margin: 0; font: 1.25rem / 1.25 var(--font-display); }
  .game, .location-name { font: 1rem / 1.25 var(--font-display); }
  .game, .count, .source, .muted, small { color: var(--muted); }
  .count, .source { font-size: var(--data-label-size); }
  .place, .empty {
    border-block-start: var(--border-width) solid var(--border);
  }
  summary { cursor: pointer; }
  .place > summary {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.75rem;
    padding: var(--data-padding);
    list-style: none;
  }
  .place > summary::-webkit-details-marker { display: none; }
  .place > summary:hover, .place > summary:focus-visible { background: var(--accent-soft); }
  .place[open] > summary .chevron { rotate: 90deg; }
  .place-body { padding: var(--data-padding); padding-block-start: 0; }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  table + table { margin-block-start: 0.75rem; }
  caption {
    padding: 0.375rem 0.5rem;
    background: var(--accent-soft);
    color: var(--page-text);
    text-align: start;
    font-weight: 600;
  }
  th, td { padding: 0.375rem 0.5rem; text-align: start; vertical-align: top; }
  th:first-child { width: 5rem; }
  th:nth-child(2) { width: 8rem; }
  tbody tr:last-child td { border-block-end: 0; }
  .numeric { font-variant-numeric: tabular-nums; }
  .conditions { margin: 0; padding: 0; list-style: none; }
  .source { margin-block-start: 0.25rem; }
  .source summary { width: fit-content; }
  .empty { margin: 0; padding: var(--data-padding); }
  .location-link { display: inline-block; margin-block-start: 0.5rem; font-size: 0.875rem; }
  @container encounters (max-width: 36rem) {
    th:first-child { width: 3.75rem; }
    th:nth-child(2) { width: 5rem; }
    .place > summary { grid-template-columns: auto minmax(0, 1fr); row-gap: 0.25rem; }
    .count { grid-column: 2; }
  }
</style>
