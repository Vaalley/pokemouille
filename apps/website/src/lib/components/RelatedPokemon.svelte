<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import type { RelatedPokemon, RelatedPokemonData } from "#lib/data/catalogue.ts";
  import { pokemonHref } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as catalogueText } from "#lib/i18n/catalogues.ts";
  import { localizeVersion } from "#lib/i18n/pokemon.ts";
  import { t } from "#lib/i18n/related.ts";
  import { normalizeSearchText } from "#lib/search/rank.ts";

  let { lang, kind, data }: {
    lang: Language;
    kind: "move" | "ability";
    data: RelatedPokemonData;
  } = $props();

  const id = $props.id();
  const selectedVersion = getSelectedVersion();
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);
  let query = $state("");
  let resultWindow: HTMLDivElement | undefined = $state();

  // Neither server rendering nor hydration guesses Scarlet before the header has
  // resolved the URL and saved preference. The loader shares the header's cache.
  onMount(() => {
    getGames().then(
      (loaded) => { games = loaded; },
      () => { failed = true; },
    );
  });

  const version = $derived(selectedVersion());
  const game = $derived(games?.find((entry) => entry.version.identifier === version) ?? null);
  const gameName = $derived(game ? localizeVersion(lang, game.version) : null);
  const introductionOrder = $derived.by(() => {
    const order = new Map<number, number>();
    for (const entry of games ?? []) {
      order.set(entry.group.id, entry.group.order);
      for (const expansion of entry.expansions) {
        if (expansion.group) order.set(expansion.group.id, expansion.group.order);
      }
    }
    return order;
  });
  const methods = $derived(new Map(data.learnMethods.map((method) => [method.id, method.name])));

  interface Match {
    pokemon: RelatedPokemon;
    learnsets: RelatedPokemon["learnsets"];
    ordinary: boolean;
    hidden: boolean;
  }

  const matches = $derived.by(() => {
    const rows: Match[] = [];
    let missingIntroduction = 0;
    if (!game || (kind === "ability" && game.group.generationId < 3)) {
      return { rows, missingIntroduction };
    }
    for (const pokemon of data.pokemon) {
      if (pokemon.generationId > game.group.generationId) continue;
      const ordinary = pokemon.abilityGenerations.includes(game.group.generationId);
      const hidden = game.group.generationId >= 5 &&
        pokemon.hiddenAbilityGenerations.includes(game.group.generationId);
      const learnsets = kind === "move"
        ? pokemon.learnsets.filter((row) => row.versionGroupId === game.group.id)
        : [];
      if (kind === "move" ? learnsets.length === 0 : !ordinary && !hidden) continue;

      const introduced = pokemon.introducedVersionGroupId === null
        ? undefined
        : introductionOrder.get(pokemon.introducedVersionGroupId);
      if (introduced === undefined) {
        missingIntroduction += 1;
        continue;
      }
      // IDs are identifiers, not release chronology (Japanese Red/Green is ID 28).
      if (introduced > game.group.order) continue;

      const seen = new Set<string>();
      const uniqueLearnsets = learnsets.filter((row) => {
        const key = `${row.learnMethodId}:${row.level}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort((a, b) => a.learnMethodId - b.learnMethodId || a.level - b.level);
      rows.push({ pokemon, learnsets: uniqueLearnsets, ordinary, hidden });
    }
    rows.sort((a, b) => a.pokemon.speciesId - b.pokemon.speciesId ||
      a.pokemon.pokemonId - b.pokemon.pokemonId);
    return { rows, missingIntroduction };
  });
  const visibleRows = $derived.by(() => {
    const term = normalizeSearchText(query);
    if (!term) return matches.rows;
    return matches.rows.filter(({ pokemon }) =>
      normalizeSearchText(pokemon.name.text).includes(term) ||
      (pokemon.form && normalizeSearchText(pokemon.form).includes(term))
    );
  });

  function href(pokemon: RelatedPokemon, selected: string) {
    return resolve(pokemonHref(lang, pokemon.speciesId, {
      version: selected,
      form: pokemon.form,
    }).slice(1) as PathnameWithSearchOrHash);
  }
</script>

<section class="page-panel related" id="related-pokemon" aria-labelledby={`${id}-heading`}>
  <div class="page-toolbar related-header">
    <h2 id={`${id}-heading`}>{t(lang, kind === "move" ? "move.heading" : "ability.heading")}</h2>
    {#if matches.rows.length > 0}
      <label class="related-search">
        <span class="visually-hidden">{catalogueText(lang, "placeholder")}</span>
        <input type="search" bind:value={query} placeholder={catalogueText(lang, "placeholder")}
          oninput={() => resultWindow?.scrollTo(0, 0)} />
      </label>
    {/if}
  </div>
  <div class="related-context" role="status" aria-atomic="true">
    {#if failed || (games && version && !game)}
      <p>{t(lang, "error")}</p>
    {:else if !game || !gameName}
      <p>{t(lang, "loading")}</p>
    {:else}
      <p class="page-meta">
        {visibleRows.length === matches.rows.length
          ? t(lang, "count", { count: matches.rows.length })
          : catalogueText(lang, "count", { filtered: visibleRows.length, total: matches.rows.length })}
        <span aria-hidden="true">·</span>
        {t(lang, "game")} <strong><Localized text={gameName} /></strong>
      </p>
    {/if}
  </div>

  {#if !failed && game && version}
    {#if kind === "ability" && game.group.generationId < 3}
      <p class="related-message">{t(lang, "beforeAbilities")}</p>
    {:else if data.pokemon.length === 0}
      <p class="related-message">{t(lang, "noSource")}</p>
    {:else if matches.rows.length === 0}
      <p class="related-message">{t(lang, kind === "move" ? "move.empty" : "ability.empty")}</p>
    {:else if visibleRows.length === 0}
      <p class="related-message">{catalogueText(lang, "empty")}</p>
    {/if}
    {#if visibleRows.length > 0}
      <p class="visually-hidden" id={`${id}-scroll`}>{t(lang, "scrollHint")}</p>
      <div class="related-window" bind:this={resultWindow} role="region" aria-labelledby={`${id}-heading`} aria-describedby={`${id}-scroll`} use:scrollable>
      <ul class="pokemon-list" role="list">
        {#each visibleRows as match (match.pokemon.pokemonId)}
          <li class="pokemon-card">
            <a href={href(match.pokemon, version)}>
              <PokemonIcon speciesId={match.pokemon.speciesId} />
              <span><Localized text={match.pokemon.name} /></span>
            </a>
            <p class="detail">
              {t(lang, "number", { id: match.pokemon.speciesId })}
              {#if match.pokemon.form}
                <span aria-hidden="true">·</span> {t(lang, "form")} <code>{match.pokemon.form}</code>
              {/if}
            </p>
            {#if kind === "move"}
              <ul class="tags" role="list">
                {#each match.learnsets as learnset (`${learnset.learnMethodId}:${learnset.level}`)}
                  {@const method = methods.get(learnset.learnMethodId)}
                  <li>
                    {#if method}
                      <Localized text={method} />
                    {:else if learnset.learnMethodId === 1}
                      {t(lang, "levelUp")}
                    {:else}
                      {t(lang, "missingMethod", { id: learnset.learnMethodId })}
                    {/if}
                    {#if learnset.learnMethodId === 1 || learnset.level > 0}
                      ({t(lang, "level", { level: learnset.level })})
                    {/if}
                  </li>
                {/each}
              </ul>
            {:else}
              <ul class="tags" role="list">
                {#if match.ordinary}<li>{t(lang, "ordinary")}</li>{/if}
                {#if match.hidden}<li>{t(lang, "hidden")}</li>{/if}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
      </div>
    {/if}
  {/if}
  <details class="page-disclosure related-scope">
    <summary>{catalogueText(lang, "aboutList")}</summary>
    <p>{t(lang, kind === "move" ? "move.scope" : "ability.scope")}</p>
    {#if matches.missingIntroduction > 0}
      <p>{t(lang, "sourceGap", { count: matches.missingIntroduction })}</p>
    {/if}
    {#if visibleRows.length > 0}<p>{t(lang, "scrollHint")}</p>{/if}
  </details>
</section>

<style>
  .related { background: var(--surface); }
  .related .related-header {
    align-items: center;
    justify-content: space-between;
    padding: var(--data-padding);
    border-block-end: var(--border-width) solid var(--border);
    background: var(--surface-muted);
  }
  h2 { margin: 0; font-size: 1.25rem; }
  .related-search { flex: 0 1 13rem; min-width: 0; }
  .related-search input { width: 100%; min-height: 2.5rem; padding: 0.375rem 0.5rem; border-radius: 0; font-size: 0.875rem; }
  .related-context { padding: var(--data-padding); }
  .related-context p, .related-scope p { margin: 0; }
  .related-context strong { color: var(--page-text); }
  .related-message { margin: 0; padding: 0 0.75rem 0.625rem; font-size: 0.875rem; }
  .related-window {
    max-height: min(30rem, 65dvh);
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding-inline: 0.75rem;
    border-block-start: var(--border-width) solid var(--border);
  }
  .pokemon-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
    gap: 0 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .pokemon-card { min-width: 0; padding: 0.125rem 0.25rem 0.625rem; border-block-end: var(--border-width) solid var(--border); overflow-wrap: anywhere; }
  .pokemon-card:has(a:is(:hover, :focus-visible)) { background: var(--accent-soft); }
  .pokemon-card > a { display: flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; font-size: 0.9375rem; font-weight: 650; text-decoration: none; }
  .pokemon-card > a:is(:hover, :focus-visible) span { text-decoration: underline; text-underline-offset: 0.2em; }
  .pokemon-card > a > span { min-width: 0; }
  .detail, .tags { margin: 0; padding-inline-start: 3rem; font-size: var(--data-label-size); }
  .detail { color: var(--muted); font-variant-numeric: tabular-nums; }
  .detail code { white-space: normal; }
  .tags { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-block-start: 0.25rem; list-style: none; }
  .tags li { min-width: 0; padding-inline: 0.3125rem; border: var(--border-width) solid var(--border); line-height: 1.35; }
  .related .related-scope { padding: 0.25rem 0.75rem; border-block-start: var(--border-width) solid var(--border); }
  .related-scope p { padding-block-end: 0.5rem; }
  @media (max-width: 36rem) {
    .related-search { flex: 1 1 100%; }
  }
</style>
