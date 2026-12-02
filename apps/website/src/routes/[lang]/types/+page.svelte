<script lang="ts">
  import { onMount } from "svelte";
  import { pushState } from "$app/navigation";
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import MatchupGroups from "#lib/components/MatchupGroups.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { pokemonHref } from "#lib/data/context.ts";
  import { filterTypeMembers } from "#lib/data/type-membership.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { defensiveMatchups, isIntroduced, offensiveMatchups } from "#lib/data/type-matchups.ts";
  import { readTypeSelection, typeSelectionUrl } from "#lib/data/type-selection.ts";
  import { typeCoverageHref } from "#lib/data/type-coverage.ts";
  import { t } from "#lib/i18n/types.ts";
  import { t as coverageText } from "#lib/i18n/type-coverage.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  let mounted = $state(false);
  const views = ["defensive", "offensive", "pokemonHeading"] as const;
  let viewMode = $state<(typeof views)[number]>("defensive");
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);
  const selectedVersion = getSelectedVersion();
  const id = $props.id();
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  const selection = $derived(readTypeSelection(mounted ? new URL(currentUrl.href).searchParams : new URLSearchParams()));
  const game = $derived(games?.find((entry) => entry.version.identifier === selectedVersion()));
  const generation = $derived(game?.group.generationId);
  const matchups = $derived(generation && !selection.invalid ? defensiveMatchups(selection.ids, generation) : null);
  const types = $derived(data.types.filter((type) => type.id >= 1 && type.id <= 18));
  const membership = $derived(game && !selection.invalid && selection.ids.length
    ? filterTypeMembers(data.typeMembers, selection.ids, game.group)
    : { rows: [], missingIntroduction: 0, missingTypes: 0 });
  const defensive = $derived([
    { label: t(data.lang, "weaknesses"), rows: matchups?.filter((row) => row.multiplier > 1).sort((a, b) => b.multiplier - a.multiplier) ?? [] },
    { label: t(data.lang, "resistances"), rows: matchups?.filter((row) => row.multiplier > 0 && row.multiplier < 1).sort((a, b) => a.multiplier - b.multiplier) ?? [] },
    { label: t(data.lang, "immunities"), rows: matchups?.filter((row) => row.multiplier === 0) ?? [] },
  ]);
  // Moves have one type, so attacks are listed per selected type rather than combined.
  const offensive = $derived(matchups && generation
    ? selection.ids.map((typeId) => {
        const rows = offensiveMatchups(typeId, generation) ?? [];
        return {
          typeId,
          groups: [
            { label: t(data.lang, "superEffective"), rows: rows.filter((row) => row.multiplier > 1) },
            { label: t(data.lang, "notVeryEffective"), rows: rows.filter((row) => row.multiplier > 0 && row.multiplier < 1) },
            { label: t(data.lang, "noEffect"), rows: rows.filter((row) => row.multiplier === 0) },
          ],
        };
      })
    : []);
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
    const url = typeSelectionUrl(new URL(currentUrl.href), ids);
    const version = selectedVersion();
    if (version) url.searchParams.set("version", version);
    if (url.href !== currentUrl.href) pushState(url, page.state);
  }
  function change(slot: number, value: string) {
    const ids = [...selection.ids];
    if (!value) ids.splice(slot, 1);
    else ids[slot] = Number(value);
    update(ids.filter((entry) => entry !== undefined));
  }
</script>

<svelte:head><title>{t(data.lang, "heading")} | Pokémouille</title></svelte:head>
<header class="page-masthead">
  <h1>{t(data.lang, "heading")}</h1>
  <p>{t(data.lang, "intro")}</p>
  <div class="page-toolbar related-tools">
    <a class="page-action" href={resolve(typeCoverageHref(data.lang, selection.invalid ? [] : selection.ids, selectedVersion()) as PathnameWithSearchOrHash)}>{coverageText(data.lang, "link")}</a>
  </div>
</header>
<form class="page-panel selection-panel" onsubmit={(event) => event.preventDefault()} aria-label={t(data.lang, "heading")}>
  <fieldset>
    <legend>{t(data.lang, "selectionHeading")}</legend>
    <div class="page-toolbar type-controls">
      {#each [0, 1] as slot}
        <div class="filter-field">
          <label for="{id}-type-{slot}">{t(data.lang, slot === 0 ? "first" : "second")}</label>
          <select id="{id}-type-{slot}" name={slot === 0 ? "type" : "type2"}
            disabled={!mounted || !game || (slot === 1 && !selection.ids.length)}
            value={selection.ids[slot] ?? ""} onchange={(event) => change(slot, event.currentTarget.value)}>
            <option value="">{t(data.lang, "choose")}</option>
            {#each types as type (type.id)}
              {@const localized = name(type.id)}
              <option value={type.id} disabled={!generation || !isIntroduced(type.id, generation) || selection.ids[1 - slot] === type.id} lang={localized.fallback && localized.sourceLanguageId === 9 ? "en" : undefined}>{localized.text}</option>
            {/each}
          </select>
        </div>
      {/each}
      <button
        class="page-action"
        type="button"
        disabled={!mounted || (!selection.ids.length && !selection.invalid)}
        onclick={(event) => {
          event.currentTarget.form?.querySelector<HTMLSelectElement>("select:not(:disabled)")?.focus();
          viewMode = "defensive";
          update([]);
        }}
      >{t(data.lang, "reset")}</button>
    </div>
  </fieldset>
</form>

{#if !mounted}
  <p role="status">{t(data.lang, "loading")}</p>
  <noscript><p>{t(data.lang, "javascript")}</p></noscript>
{:else if failed}
  <p role="alert">{t(data.lang, "error")}</p>
  <button class="page-action" type="button" onclick={() => void load()}>{t(data.lang, "retry")}</button>
{:else if !game}
  <p role="status">{t(data.lang, "loading")}</p>
{:else if selection.invalid}
  <p role="status">{t(data.lang, "invalid")}</p>
{:else if !selection.ids.length}
  <p role="status">{t(data.lang, "empty")}</p>
{:else}
  <div class="page-toolbar result-views">
    {#each views as view (view)}
      <button
        class="page-action view-action"
        type="button"
        aria-controls="{id}-view"
        aria-pressed={viewMode === view}
        onclick={() => (viewMode = view)}
      >{t(data.lang, view)}</button>
    {/each}
  </div>
  <section class="result-view" id="{id}-view" aria-labelledby="{id}-view-heading">
    <header class="result-heading">
      <h2 id="{id}-view-heading">{t(data.lang, viewMode)}</h2>
      <div class="selected-types">
        {#each selection.ids as typeId (typeId)}
          <TypeBadge {typeId} name={name(typeId)} linked={false} />
        {/each}
      </div>
    </header>
    {#if viewMode === "pokemonHeading"}
      <p class="page-meta result-count" role="status">{t(data.lang, "pokemonCount", { count: membership.rows.length })}</p>
      {#if membership.missingIntroduction}
        <p class="page-meta">{t(data.lang, "introductionGap", { count: membership.missingIntroduction })}</p>
      {/if}
      {#if membership.missingTypes}
        <p class="page-meta">{t(data.lang, "typeGap", { count: membership.missingTypes })}</p>
      {/if}
      {#if membership.rows.length}
        <ul class="pokemon-list">
          {#each membership.rows as pokemon (`${pokemon.pokemonId}:${pokemon.form ?? ""}`)}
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
      {:else}
        <p>{t(data.lang, "pokemonEmpty")}</p>
      {/if}
    {:else if !matchups}
      <p role="status">{t(data.lang, "unavailable")}</p>
    {:else if viewMode === "defensive"}
      <MatchupGroups groups={defensive} {name} heading="h3" none={t(data.lang, "none")} lang={data.lang} version={game.version.identifier} />
    {:else}
      {#each offensive as attack (attack.typeId)}
        <div class="attack-result">
          {#if offensive.length > 1}<h3>{t(data.lang, "attacking", { type: name(attack.typeId).text })}</h3>{/if}
          <MatchupGroups groups={attack.groups} {name} heading={offensive.length > 1 ? "h4" : "h3"} none={t(data.lang, "none")} lang={data.lang} version={game.version.identifier} />
        </div>
      {/each}
    {/if}
    {#if viewMode === "pokemonHeading" || matchups}
      <details class="page-disclosure">
        <summary>{coverageText(data.lang, "dataNotes")}</summary>
        <p>{viewMode === "pokemonHeading"
          ? t(data.lang, "pokemonScope")
          : t(data.lang, viewMode === "defensive" ? "scope" : "offensiveScope", { generation: game.group.generationId })}</p>
      </details>
    {/if}
  </section>
{/if}

<style>
  .related-tools { margin-block-start: 0.75rem; }
  .selection-panel { padding: var(--data-padding); }
  fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
  legend { max-width: 100%; padding: 0; margin-block-end: 0.5rem; font: 1.25rem / 1.25 var(--font-display); overflow-wrap: anywhere; }
  .type-controls { align-items: end; }
  .filter-field { max-inline-size: 15rem; }
  .filter-field label { font-size: var(--data-label-size); font-weight: 600; }
  .filter-field select { min-height: 2.5rem; padding-inline: 0.5rem; }
  select, button { max-width: 100%; }
  .result-views { margin-block: 1.25rem 0.625rem; }
  .view-action[aria-pressed="true"] { box-shadow: inset 0 -2px var(--page-text); }
  .result-view { min-width: 0; border-block-start: var(--border-width) solid var(--border); }
  .result-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem 1rem; margin-block: 0.75rem; }
  .result-heading h2 { margin: 0; font: 1.25rem / 1.25 var(--font-display); overflow-wrap: anywhere; }
  .selected-types { display: flex; flex-wrap: wrap; gap: 0.375rem; }
  .attack-result + .attack-result { margin-block-start: 1rem; padding-block-start: 0.75rem; border-block-start: var(--border-width) solid var(--border); }
  .attack-result > h3 { margin-block: 0 0.5rem; font: 1.125rem / 1.25 var(--font-display); }
  ul { list-style: none; padding: 0; }
  .pokemon-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 0 1.25rem; }
  .pokemon-list li { min-width: 0; border-block-end: var(--border-width) solid var(--border); }
  .pokemon-list a { display: flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; padding: 0.25rem; font-weight: 600; overflow-wrap: anywhere; text-decoration: none; }
  .pokemon-list a:is(:hover, :focus-visible) { background: var(--accent-soft); text-decoration: underline; }
  .pokemon-list a > span { min-width: 0; }
  @media (max-width: 28rem) {
    .type-controls .filter-field { flex-basis: 100%; max-inline-size: none; }
  }
  @media (forced-colors: active) {
    .view-action[aria-pressed="true"] { text-decoration: underline; }
  }
</style>
