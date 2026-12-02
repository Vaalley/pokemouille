<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import ItemIcon from "#lib/components/ItemIcon.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { pokemonHref, readPreference, resolveContext } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { selectLocationEncounters } from "#lib/data/location-encounters.ts";
  import { t as encounters } from "#lib/i18n/encounters.ts";
  import { t } from "#lib/i18n/locations.ts";
  import { versionName } from "#lib/i18n/pokemon.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const lang = $derived(data.lang);
  const location = $derived(data.encounters);
  const id = $props.id();
  const selectedVersion = getSelectedVersion();
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);

  async function load() {
    failed = false;
    try {
      games = await getGames();
    } catch {
      failed = true;
    }
  }
  onMount(() => {
    void load();
  });

  // An encounter-page retry can recover before the header has resolved its game.
  const currentVersion = $derived(selectedVersion() ?? (games
    ? resolveContext({
      url: page.shallow?.url ?? page.url,
      language: lang,
      games,
      savedVersion: readPreference("version"),
    }).version
    : null));
  const game = $derived(games?.find((entry) => entry.version.identifier === currentVersion) ?? null);
  const gameName = $derived(game ? versionName(lang, game.version) : "");
  const view = $derived(game ? selectLocationEncounters(location, game.version.id) : null);
  const directoryHref = $derived(resolve(`${lang}/location/${currentVersion ? `?version=${encodeURIComponent(currentVersion)}` : ""}` as PathnameWithSearchOrHash));
  const stateMessage = $derived(view && view.status !== "rows" ? t(lang, `state.${view.status}`, { game: gameName }) : null);
  // Only selectable games can be linked; other source versions are not game choices.
  const otherGames = $derived.by(() => {
    if (!view || !games || !game) return [];
    const loaded = games;
    return view.versionIds
      .filter((versionId) => versionId !== game.version.id)
      .flatMap((versionId) => loaded.filter((entry) => entry.version.id === versionId));
  });

  function locationHref(version: string) {
    return resolve(`${lang}/location/${location.location.id}/?version=${encodeURIComponent(version)}` as PathnameWithSearchOrHash);
  }
</script>

<svelte:head>
  <title>{t(lang, "meta.title", { name: location.location.name.text })}</title>
  <meta name="description" content={t(lang, "meta.description", { name: location.location.name.text })} />
</svelte:head>

<article class="location-detail">
  <nav class="directory-link" aria-label={t(lang, "back")}>
    <a class="page-action" href={directoryHref}><span aria-hidden="true">←</span> {t(lang, "back")}</a>
  </nav>
  <header class="page-masthead">
    <h1 class="location-title"><ItemIcon identifier="town-map" /> <span><Localized text={location.location.name} /></span></h1>
    <p><span class="page-meta">{t(lang, "region")}:</span>
      {#if location.region}<Localized text={location.region.name} />{:else}{t(lang, "noRegion")}{/if}
    </p>
  </header>

  <section class="page-panel encounter-section" aria-labelledby="{id}-heading">
    <header class="encounter-header">
      <h2 id="{id}-heading">{game ? t(lang, "game", { game: gameName }) : encounters(lang, "heading")}</h2>
    </header>
    <noscript><p class="state-message">{t(lang, "noscript")}</p></noscript>
    {#if failed}
      <div class="state-message">
        <p role="alert">{t(lang, "gamesFailed")}</p>
        <button class="page-action" type="button" onclick={() => void load()}>{t(lang, "retry")}</button>
      </div>
    {:else if !view || !game}
      <p class="state-message pending" role="status">{t(lang, "loading")}</p>
    {:else}
      {#if stateMessage}
        <p class="state-message">{stateMessage}</p>
      {/if}
      {#if otherGames.length > 0}
        <details class="page-disclosure other-games" open={Boolean(stateMessage)}>
          <summary>{t(lang, "otherGames")}</summary>
          <ul class="page-toolbar" role="list">
            {#each otherGames as other (other.version.id)}
              <li><a class="page-action" href={locationHref(other.version.identifier)}>{versionName(lang, other.version)}</a></li>
            {/each}
          </ul>
        </details>
      {/if}
      {#if view.status === "rows"}
        <p class="page-meta scroll-hint" id="{id}-scroll">{encounters(lang, "scrollHint")}</p>
        {#key `${location.location.id}:${game.version.id}`}
          {#each view.areas as area, index (area.area.id)}
            {@const rowCount = area.methods.reduce((count, method) => count + method.rows.length, 0)}
            <details class="area" open={index === 0}>
              <summary>
                <span class="area-chevron" aria-hidden="true"></span>
                <span class="area-name"><Localized text={area.area.name} /></span>
                <span class="page-meta area-count">{encounters(lang, "rowCount", { count: rowCount })}</span>
              </summary>
              <div class="area-content">
                {#each area.methods as group (group.method.id)}
                  {@const label = t(lang, "table", { area: area.area.name.text, method: group.method.name.text })}
                  <section class="method" aria-labelledby="{id}-method-{area.area.id}-{group.method.id}">
                    <header class="method-heading">
                      <h3 id="{id}-method-{area.area.id}-{group.method.id}"><Localized text={group.method.name} /></h3>
                      <p class="page-meta">{encounters(lang, "rowCount", { count: group.rows.length })}</p>
                    </header>
                    <div class="table-scroll" role="region" aria-label={label} aria-describedby="{id}-scroll" use:scrollable>
                      <table>
                        <caption class="visually-hidden">{label}</caption>
                        <thead>
                          <tr>
                            <th scope="col">{t(lang, "pokemon")}</th>
                            <th scope="col">{encounters(lang, "levels")}</th>
                            <th scope="col">{encounters(lang, "rarity")}</th>
                            <th scope="col">{encounters(lang, "conditions")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {#each group.rows as { row, pokemon, conditions } (row.id)}
                            <tr>
                              <th scope="row">
                                <a href={resolve(pokemonHref(lang, pokemon.speciesId, { version: game.version.identifier, form: pokemon.form }).slice(1) as PathnameWithSearchOrHash)}>
                                  <PokemonIcon speciesId={pokemon.speciesId} />
                                  <span class="pokemon-name"><Localized text={pokemon.name} /></span>
                                </a>
                              </th>
                              <td class="numeric">{row.minLevel === row.maxLevel ? row.minLevel : `${row.minLevel}–${row.maxLevel}`}</td>
                              <td class="numeric rarity">{row.slot.rarity}%</td>
                              <td>
                                {#if conditions.length}
                                  <ul class="conditions" role="list">
                                    {#each conditions as condition (condition.id)}
                                      <li>
                                        <span class="page-meta"><Localized text={condition.condition.name} />:</span>
                                        <Localized text={condition.name} />
                                        <small class="page-meta">({encounters(lang, condition.isDefault ? "default" : "nonDefault")})</small>
                                      </li>
                                    {/each}
                                  </ul>
                                {:else}
                                  <span class="page-meta">{encounters(lang, "noConditions")}</span>
                                {/if}
                                {#if row.incompleteConditions}
                                  <p class="page-meta condition-warning">{encounters(lang, "incompleteConditions")}</p>
                                {/if}
                                <details class="page-disclosure slot">
                                  <summary>{row.slot.slot === null ? encounters(lang, "slotUnknown") : encounters(lang, "slotNumber", { slot: row.slot.slot })}</summary>
                                  <span>{encounters(lang, "sourceSlot", { id: row.slot.id })} · {encounters(lang, "sourceRow", { id: row.id })}</span>
                                </details>
                              </td>
                            </tr>
                          {/each}
                        </tbody>
                      </table>
                    </div>
                  </section>
                {/each}
              </div>
            </details>
          {/each}
        {/key}
      {/if}
    {/if}
    <details class="page-disclosure record-notes">
      <summary>{encounters(lang, "about")}</summary>
      {#if view?.status === "rows"}
        <p>{encounters(lang, "rarityNote")}</p>
        <p>{encounters(lang, "defaultNote")}</p>
        <p>{t(lang, "formsNote")}</p>
      {/if}
      <p>{t(lang, "limits")}</p>
    </details>
  </section>
</article>

<style>
  .location-detail { min-width: 0; }
  .directory-link { margin-block-end: 0.75rem; }
  .location-title { display: flex; align-items: center; gap: 0.625rem; }
  .encounter-header, .state-message, .scroll-hint, .record-notes.page-disclosure, .other-games.page-disclosure { padding: var(--data-padding); }
  .encounter-header h2 { margin: 0; font-size: 1.375rem; }
  .record-notes p { max-width: var(--measure); margin: 0.375rem 0 0; }
  .state-message, .scroll-hint { margin: 0; overflow-wrap: anywhere; }
  .state-message, .other-games, .record-notes, .area { border-block-start: var(--border-width) solid var(--border); }
  .state-message p { margin: 0 0 0.5rem; }
  .other-games ul { padding: 0; margin: 0.5rem 0 0; list-style: none; }
  .area > summary {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.375rem 0.75rem;
    min-height: 2.75rem;
    padding: var(--data-padding);
    list-style: none;
    cursor: pointer;
  }
  .area > summary::-webkit-details-marker { display: none; }
  .area > summary:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .area-chevron {
    width: 0.42rem;
    height: 0.42rem;
    border: solid currentColor;
    border-width: 0 var(--border-width) var(--border-width) 0;
    transform: rotate(-45deg);
  }
  .area[open] > summary .area-chevron { transform: rotate(45deg); }
  .area-name { font: 1.125rem/1.25 var(--font-display); overflow-wrap: anywhere; }
  .area-count, .method-heading p, .numeric { font-variant-numeric: tabular-nums; }
  .area-content { display: grid; min-width: 0; gap: 1rem; padding: var(--data-padding); }
  .method { min-width: 0; border: var(--border-width) solid var(--border); }
  .method-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
    padding: 0.375rem 0.625rem;
    background: var(--accent-soft);
  }
  .method-heading h3 { margin: 0; font: 1.0625rem/1.25 var(--font-display); overflow-wrap: anywhere; }
  .method-heading p { margin: 0; }
  .table-scroll { min-width: 0; max-height: min(28rem, 70vh); overflow: auto; overscroll-behavior: contain; }
  table { width: 100%; min-width: 36rem; border-collapse: separate; border-spacing: 0; text-align: start; font-size: 0.875rem; }
  th, td { padding: 0.375rem 0.625rem; vertical-align: middle; border-block-end: var(--border-width) solid var(--border); }
  thead th { position: sticky; inset-block-start: 0; z-index: 1; background: var(--surface); border-block-end-color: var(--border-strong); font-size: var(--data-label-size); font-weight: 600; }
  tbody tr:last-child > * { border-block-end: 0; }
  tbody tr:is(:hover, :focus-within) { background: var(--accent-soft); }
  th[scope="row"] { min-width: 11rem; font-weight: 600; }
  th[scope="row"] a { display: inline-flex; align-items: center; gap: 0.375rem; min-height: 2.75rem; }
  .pokemon-name { overflow-wrap: anywhere; }
  .numeric { white-space: nowrap; }
  .rarity { font-weight: 600; }
  .conditions { padding: 0; margin: 0; list-style: none; }
  .conditions li + li { margin-block-start: 0.25rem; }
  .condition-warning { margin: 0.375rem 0 0; }
  .slot.page-disclosure { padding: 0; }
  @media (max-width: 34rem) {
    .area > summary { grid-template-columns: auto minmax(0, 1fr); }
    .area-count { grid-column: 2; }
    tr > :first-child { position: sticky; inset-inline-start: 0; z-index: 1; background: var(--surface); border-inline-end: var(--border-width) solid var(--border); }
    thead tr > :first-child { z-index: 2; }
    tbody tr:is(:hover, :focus-within) > :first-child { background: var(--accent-soft); }
    th[scope="row"] { min-width: 8.5rem; }
  }
  @media (scripting: none) {
    .pending { display: none; }
  }
</style>
