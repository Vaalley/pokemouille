<script lang="ts">
  import { onMount } from "svelte";
  import { pushState } from "$app/navigation";
  import { page } from "$app/state";
  import { asset, resolve } from "$app/paths";
  import type { AssetPath, PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../../packages/pokemon-data/src/localization.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { pokemonHref } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import {
    attackSelectionUrl,
    combinationKey,
    defendingChart,
    existingCombinations,
    formatMultiplier,
    readAttackSelection,
    resistantCombinations,
    theoreticalCombinations,
    typeCoverage,
  } from "#lib/data/type-coverage.ts";
  import { isIntroduced } from "#lib/data/type-matchups.ts";
  import { typesHref } from "#lib/data/type-selection.ts";
  import { t } from "#lib/i18n/type-coverage.ts";
  import { t as matchupText } from "#lib/i18n/types.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let mounted = $state(false);
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);
  let theoretical = $state(false);
  let chartOpen = $state(false);
  let selectedColumnsOnly = $state(false);
  // Long Pokémon lists render only once their bucket is opened.
  let open = $state<Record<number, boolean>>({});
  const selectedVersion = getSelectedVersion();
  const id = $props.id();
  // Kit 3 keeps shallow history in page.shallow without replacing page.url.
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  // Prerendered HTML cannot know query parameters: hydrate before reading them.
  const selection = $derived(readAttackSelection(mounted ? new URL(currentUrl.href).searchParams : new URLSearchParams()));
  const game = $derived(games?.find((entry) => entry.version.identifier === selectedVersion()));
  const generation = $derived(game?.group.generationId);
  const types = $derived(data.types.filter((type) => type.id >= 1 && type.id <= 18));
  const chartTypes = $derived(generation ? types.filter((type) => isIntroduced(type.id, generation)) : []);
  const attackIds = $derived(new Set(selection.ids));
  const hasSelectedColumns = $derived(chartTypes.some((type) => attackIds.has(type.id)));
  const chartFocused = $derived(selectedColumnsOnly && hasSelectedColumns);
  const visibleChartTypes = $derived(chartFocused ? chartTypes.filter((type) => attackIds.has(type.id)) : chartTypes);
  const coverage = $derived(game && !selection.invalid ? typeCoverage(data.typeMembers, selection.ids, game.group) : null);
  const existing = $derived(game ? existingCombinations(data.typeMembers, game.group) : []);
  const resistant = $derived(coverage && generation ? resistantCombinations(existing, selection.ids, generation) : []);
  const chart = $derived(chartOpen && generation ? defendingChart(theoretical ? theoreticalCombinations(generation) : existing, generation) : []);

  async function load() {
    failed = false;
    try {
      games = await getGames();
    } catch {
      failed = true;
    }
  }
  onMount(() => { mounted = true; void load(); });
  function name(typeId: number) {
    const type = types.find((entry) => entry.id === typeId);
    return localize(type?.names ?? [], data.lang, type?.identifier ?? String(typeId));
  }
  function update(ids: number[]) {
    const url = attackSelectionUrl(new URL(currentUrl.href), ids);
    const version = selectedVersion();
    if (version) url.searchParams.set("version", version);
    if (url.href !== currentUrl.href) pushState(url, page.state);
  }
  function toggle(typeId: number, checked: boolean) {
    update(checked ? [...selection.ids, typeId] : selection.ids.filter((entry) => entry !== typeId));
  }
  function effect(multiplier: number) {
    return multiplier === 0 ? "immune" : multiplier < 1 ? "resisted" : multiplier > 1 ? "weak" : "neutral";
  }
</script>

<svelte:head><title>{t(data.lang, "heading")} | Pokémouille</title></svelte:head>
<header class="page-masthead">
  <h1>{t(data.lang, "heading")}</h1>
  <p>{t(data.lang, "intro")}</p>
  <div class="page-toolbar related-tools">
    <a class="page-action" href={resolve(typesHref(data.lang, [], selectedVersion()) as PathnameWithSearchOrHash)}>{t(data.lang, "back")}</a>
  </div>
</header>
<form class="page-panel selection-panel" onsubmit={(event) => event.preventDefault()} aria-label={t(data.lang, "heading")}>
  <fieldset class="attack-types">
    <legend>{t(data.lang, "attackLegend")}</legend>
    <div class="attack-options">
      {#each types as type (type.id)}
        {@const checked = attackIds.has(type.id)}
        <label class:chosen={checked}>
          <input type="checkbox" name="attack" value={type.id} {checked}
            disabled={!mounted || !generation || (!checked && !isIntroduced(type.id, generation))}
            onchange={(event) => toggle(type.id, event.currentTarget.checked)} />
          <img src={asset(`type-icons/${type.identifier}.svg` as AssetPath)} alt="" width="22" height="22" />
          <span><Localized text={name(type.id)} /></span>
        </label>
      {/each}
    </div>
  </fieldset>
  <div class="page-toolbar attack-actions">
    <button
      class="page-action"
      type="button"
      disabled={!mounted || (!selection.ids.length && !selection.invalid)}
      onclick={(event) => {
        event.currentTarget.form?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
        update([]);
      }}
    >{t(data.lang, "reset")}</button>
  </div>
</form>

{#if !mounted}
  <p role="status">{t(data.lang, "loading")}</p>
  <noscript><p>{t(data.lang, "javascript")}</p></noscript>
{:else if failed}
  <p role="alert">{t(data.lang, "error")}</p>
  <button class="page-action" type="button" onclick={() => void load()}>{t(data.lang, "retry")}</button>
{:else if !game || !generation}
  <p role="status">{t(data.lang, "loading")}</p>
{:else}
  <section class="page-panel result-panel" aria-labelledby={`${id}-coverage`}>
    <h2 id={`${id}-coverage`}>{t(data.lang, "coverageHeading")}</h2>
    {#if selection.invalid}
      <p role="status">{t(data.lang, "invalid")}</p>
    {:else if !selection.ids.length}
      <p role="status">{t(data.lang, "empty")}</p>
    {:else if !coverage}
      <p role="status">{t(data.lang, "unavailable")}</p>
    {:else}
      <h3>{t(data.lang, "bucketsLabel")}</h3>
      {#if coverage.missingIntroduction}
        <p class="page-meta gap-note">{t(data.lang, "introductionGap", { count: coverage.missingIntroduction })}</p>
      {/if}
      {#if coverage.missingTypes}
        <p class="page-meta gap-note">{t(data.lang, "typeGap", { count: coverage.missingTypes })}</p>
      {/if}
      <p class="visually-hidden" role="status">{coverage.buckets.map((bucket) => t(data.lang, "bucketSummary", { multiplier: formatMultiplier(bucket.multiplier), count: bucket.members.length })).join(" · ")}</p>
      <div class="buckets">
      {#each coverage.buckets as bucket (bucket.multiplier)}
        {#if bucket.members.length}
          <details class="bucket" bind:open={open[bucket.multiplier]}>
            <summary data-effect={effect(bucket.multiplier)}>
              <span class="multiplier">{formatMultiplier(bucket.multiplier)}</span>
              <span>{t(data.lang, "bucketCount", { count: bucket.members.length })}</span>
            </summary>
            {#if open[bucket.multiplier]}
              <ul class="species-list">
                {#each bucket.members as pokemon (`${pokemon.pokemonId}:${pokemon.form ?? ""}`)}
                  <li>
                    <a href={resolve(pokemonHref(data.lang, pokemon.speciesId, {
                      version: game.version.identifier, form: pokemon.form,
                    }).slice(1) as PathnameWithSearchOrHash)}>
                      <PokemonIcon speciesId={pokemon.speciesId} />
                      <span><Localized text={pokemon.name} /></span>
                    </a>
                  </li>
                {/each}
              </ul>
            {/if}
          </details>
        {:else}
          <div class="bucket-empty" data-effect={effect(bucket.multiplier)}>
            <span class="multiplier">{formatMultiplier(bucket.multiplier)}</span>
            <span>{t(data.lang, "bucketCount", { count: 0 })}</span>
          </div>
        {/if}
      {/each}
      </div>

      <h3>{t(data.lang, "resistHeading")}</h3>
      {#if resistant.length}
        <ul class="combinations">
          {#each resistant as row (combinationKey(row.types))}
            <li data-effect={effect(row.multiplier)}>
              {#each row.types as typeId (typeId)}
                <TypeBadge {typeId} name={name(typeId)} defendingTypes={row.types} />
              {/each}
              <strong class="multiplier">{formatMultiplier(row.multiplier)}</strong>
            </li>
          {/each}
        </ul>
      {:else}
        <p>{t(data.lang, "resistNone")}</p>
      {/if}
      <details class="page-disclosure coverage-notes">
        <summary>{t(data.lang, "dataNotes")}</summary>
        <p>{t(data.lang, "coverageScope", { generation })}</p>
        <p>{t(data.lang, "resistScope")}</p>
      </details>
    {/if}
  </section>

  <details class="page-panel chart-panel" bind:open={chartOpen}>
    <summary class="chart-trigger"><h2>{t(data.lang, "chartHeading")}</h2></summary>
    {#if chartOpen}
    <div class="chart-tools">
    <div class="page-toolbar">
      <label class="toggle">
        <input type="checkbox" bind:checked={theoretical} />
        {t(data.lang, "theoretical")}
      </label>
      <label class="toggle">
        <input type="checkbox" checked={chartFocused} disabled={!hasSelectedColumns}
          onchange={(event) => (selectedColumnsOnly = event.currentTarget.checked)} />
        {t(data.lang, "selectedColumns")}
      </label>
    </div>
    <ul class="chart-legend" aria-label={matchupText(data.lang, "heading")}>
      <li data-effect="weak"><span class="multiplier">×2 / ×4</span><span>{matchupText(data.lang, "weaknesses")}</span></li>
      <li data-effect="neutral"><span class="multiplier">×1</span><span>{matchupText(data.lang, "neutral")}</span></li>
      <li data-effect="resisted"><span class="multiplier">×½ / ×¼</span><span>{matchupText(data.lang, "resistances")}</span></li>
      <li data-effect="immune"><span class="multiplier">×0</span><span>{matchupText(data.lang, "immunities")}</span></li>
    </ul>
    <p class="page-meta result-count" role="status">
      {theoretical
        ? t(data.lang, "theoreticalCount", { count: chart.length, generation })
        : t(data.lang, "existingCount", { count: chart.length })}
    </p>
    <p class="page-meta chart-navigation" id={`${id}-chart-navigation`}>{matchupText(data.lang, "chartNavigation")}</p>
    </div>
    <div class="table-scroll chart-scroll" role="region" aria-labelledby={`${id}-chart-caption`} aria-describedby={`${id}-chart-navigation`} use:scrollable>
      <table class="chart">
        <caption id={`${id}-chart-caption`}>{t(data.lang, "chartCaption", { generation })}</caption>
        <thead>
          <tr>
            <th scope="col">{t(data.lang, "defending")}</th>
            {#each visibleChartTypes as type (type.id)}
              <th scope="col" class:selected={attackIds.has(type.id)}>
                <span class="attack-head">
                  <img src={asset(`type-icons/${type.identifier}.svg` as AssetPath)} alt="" width="22" height="22" />
                  <span><Localized text={name(type.id)} /></span>
                </span>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each chart as row (combinationKey(row.types))}
            <tr>
              <th scope="row">
                <a href={resolve(typesHref(data.lang, row.types, game.version.identifier) as PathnameWithSearchOrHash)}>
                  {#each row.types as typeId, index (typeId)}{#if index} / {/if}<Localized text={name(typeId)} />{/each}
                </a>
              </th>
              {#each row.multipliers as cell (cell.typeId)}
                {#if !chartFocused || attackIds.has(cell.typeId)}
                  <td class="numeric" class:selected={attackIds.has(cell.typeId)} data-effect={effect(cell.multiplier)}>
                    <span class="multiplier">{formatMultiplier(cell.multiplier)}</span>
                  </td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <details class="page-disclosure coverage-notes">
      <summary>{t(data.lang, "dataNotes")}</summary>
      <p>{t(data.lang, "chartScope", { generation })}</p>
    </details>
    {/if}
  </details>
{/if}

<style>
  .related-tools { margin-block-start: 0.75rem; }
  .selection-panel { padding: var(--data-padding); }
  .attack-types { min-width: 0; margin: 0; padding: 0; border: 0; }
  legend { max-width: 100%; padding: 0; margin-block-end: 0.625rem; font: 1.25rem / 1.25 var(--font-display); overflow-wrap: anywhere; }
  .attack-options { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 8rem), 1fr)); gap: 0.375rem; }
  .attack-options label, .toggle { display: flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; cursor: pointer; }
  .attack-options label { min-width: 0; padding: 0.375rem 0.5rem; border: var(--border-width) solid var(--border-strong); background: var(--surface); font-size: var(--data-label-size); font-weight: 600; }
  .attack-options label > span { min-width: 0; overflow-wrap: anywhere; }
  .attack-options label > img { flex: 0 0 22px; }
  .attack-options label.chosen { border-color: var(--accent); background: var(--accent-soft); font-weight: 700; }
  .attack-options label:not(:has(input:disabled)):hover { border-color: var(--accent); }
  .attack-options label:has(input:focus-visible) { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
  .attack-options label:has(input:disabled) { color: var(--muted); border-style: dashed; cursor: not-allowed; }
  input[type="checkbox"] { flex: 0 0 1.25rem; width: 1.25rem; height: 1.25rem; margin: 0; }
  .attack-actions { margin-block-start: 0.625rem; }
  .result-panel, .chart-panel { margin-block-start: 1.25rem; }
  :is(.result-panel, .chart-trigger) h2, .result-panel > h3 { margin: 0; font: 1.25rem / 1.25 var(--font-display); overflow-wrap: anywhere; }
  .result-panel > h3 { font-size: 1.0625rem; }
  .result-panel > :is(h2, h3, p), .chart-tools, .coverage-notes { padding: var(--data-padding); }
  .result-panel > :is(h3, p) { margin: 0; }
  .result-panel > h3 { border-block-start: var(--border-width) solid var(--border); }
  .result-panel > .gap-note { padding-block-start: 0; }
  .multiplier { display: inline-block; min-width: 3.25rem; padding: 0.1rem 0.4rem; border: var(--border-width) solid var(--border-strong); border-radius: 0; background: var(--surface); color: var(--page-text); font-size: 0.9375rem; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: center; }
  [data-effect="weak"] .multiplier { border-width: var(--border-width); background: var(--accent-soft); font-weight: 700; }
  [data-effect="resisted"] .multiplier { border-style: dashed; }
  [data-effect="immune"] .multiplier { border-width: var(--border-width); border-style: double; font-weight: 700; }
  [data-effect="neutral"] .multiplier { border-color: transparent; background: transparent; color: var(--muted); }
  .buckets { border-block-start: var(--border-width) solid var(--border); }
  .bucket, .bucket-empty { margin: 0; }
  .buckets > * + * { border-block-start: var(--border-width) solid var(--border); }
  .bucket > summary, .bucket-empty { min-height: 2.75rem; padding: 0.375rem 0.75rem; font-size: var(--data-label-size); overflow-wrap: anywhere; }
  .bucket > summary { cursor: pointer; font-weight: 600; }
  .bucket > summary:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .bucket summary .multiplier, .bucket-empty .multiplier { margin-inline-end: 0.5rem; }
  .bucket-empty { display: flex; flex-wrap: wrap; align-items: center; padding-inline-start: 1.625rem; color: var(--muted); }
  .species-list { margin: 0; padding: var(--data-padding); list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: 0.25rem 0.75rem; }
  .species-list li, .species-list a > span { min-width: 0; }
  .species-list a { display: flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; padding: 0.25rem; overflow-wrap: anywhere; }
  .species-list a:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .combinations { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 0 1rem; margin: 0; padding: 0 0.75rem; list-style: none; }
  .combinations li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; min-width: 0; padding: 0.75rem 0; border-block-end: var(--border-width) solid var(--border); }
  .combinations .multiplier { margin-inline-start: auto; }
  .coverage-notes { border-block-start: var(--border-width) solid var(--border); }
  .chart-trigger { min-height: 2.75rem; padding: var(--data-padding); cursor: pointer; }
  .chart-trigger h2 { display: inline; }
  .chart-trigger:is(:hover, :focus-visible), .chart-panel[open] .chart-trigger { background: var(--surface-muted); }
  .chart-tools, .chart-scroll { border-block-start: var(--border-width) solid var(--border); }
  .chart-legend { display: flex; flex-wrap: wrap; gap: 0.375rem 0.75rem; padding: 0; margin-block: 0.5rem; list-style: none; }
  .chart-legend li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-size: var(--data-label-size); }
  .toggle { padding-block: 0.25rem; }
  .toggle:has(:disabled) { color: var(--muted); cursor: default; }
  .chart-navigation, .chart-tools > .result-count { margin: 0; }
  .chart-scroll { width: 100%; max-height: 65dvh; overflow: auto; overscroll-behavior: contain; isolation: isolate; }
  .chart { width: max-content; min-width: 100%; margin: 0; border-collapse: separate; border-spacing: 0; }
  .chart caption { max-width: min(60ch, calc(100vw - 3rem)); text-align: start; padding: var(--data-padding); font: 1rem / 1.25 var(--font-display); overflow-wrap: anywhere; }
  .chart :is(th, td) { padding: 0.4rem; border-block-end: var(--border-width) solid var(--border); border-inline-end: var(--border-width) solid var(--border); }
  .chart thead th { position: sticky; top: 0; z-index: 2; background: var(--surface-muted); vertical-align: bottom; border-block-end: var(--border-width) solid var(--border-strong); }
  .chart th[scope="row"] { position: sticky; left: 0; z-index: 1; background: var(--surface-muted); text-align: start; font-size: var(--data-label-size); font-weight: 600; border-inline-end: var(--border-width) solid var(--border-strong); }
  .chart th:first-child { min-width: 7rem; width: 8.5rem; max-width: 8.5rem; overflow-wrap: anywhere; }
  .chart th[scope="row"] a { display: flex; align-items: center; max-width: 7.5rem; min-height: 2.75rem; padding-block: 0.25rem; }
  .chart thead th:first-child { left: 0; z-index: 3; text-align: start; border-inline-end: var(--border-width) solid var(--border-strong); }
  .attack-head { display: flex; flex-direction: column; align-items: center; justify-content: end; gap: 0.25rem; width: 4.5rem; min-height: 3.75rem; font-size: var(--data-label-size); font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
  .attack-head img { flex: 0 0 22px; }
  .chart td { text-align: center; }
  .chart .selected { background: var(--accent-soft); }
  .chart thead th.selected { border-block-end-color: var(--page-text); }
  .chart thead th.selected .attack-head { font-weight: 700; }
  .chart tbody tr:last-child :is(th, td) { border-block-end: 0; }
  @media (max-width: 30rem) {
    .attack-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .attack-options label { gap: 0.375rem; padding: 0.5rem 0.375rem; font-size: 0.75rem; }
    .attack-options label > img { flex-basis: 1rem; width: 1rem; height: 1rem; }
    .attack-options input[type="checkbox"] { flex-basis: 1rem; width: 1rem; height: 1rem; }
    .chart th:first-child { min-width: 6rem; width: 7rem; max-width: 7rem; }
    .chart th[scope="row"] a { max-width: 6rem; }
  }
</style>
