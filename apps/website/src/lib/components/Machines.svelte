<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import ItemIcon from "#lib/components/ItemIcon.svelte";
  import MoveIcon from "#lib/components/MoveIcon.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { pokemonHref } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { machinesForGroup, type MachinesData } from "#lib/data/machines.ts";
  import { t as catalogueText } from "#lib/i18n/catalogues.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/machines.ts";
  import { localizeVersion } from "#lib/i18n/pokemon.ts";

  let { lang, kind, data }: {
    lang: Language;
    kind: "item" | "move";
    data: MachinesData;
  } = $props();
  const id = $props.id();
  const selectedVersion = getSelectedVersion();
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);
  onMount(() => {
    getGames().then(
      (loaded) => { games = loaded; },
      () => { failed = true; },
    );
  });
  const version = $derived(selectedVersion());
  const game = $derived(games?.find((entry) => entry.version.identifier === version) ?? null);
  const gameName = $derived(game ? localizeVersion(lang, game.version) : null);
  const mappings = $derived(game ? machinesForGroup(data, game.group.id) : []);
</script>

<section class="page-panel machines" id="machine-mappings" aria-labelledby={`${id}-heading`}>
  <h2 id={`${id}-heading`}>{t(lang, kind === "item" ? "item.heading" : "move.heading")}</h2>
  {#if data.mappings.length > 0}
    <noscript><p class="machine-message">{t(lang, "nojs")}</p></noscript>
  {/if}
  <div role="status" aria-live="polite" aria-atomic="true">
    {#if data.mappings.length === 0}
      <p class="machine-message">{t(lang, "empty")}</p>
    {:else if failed || (games && version && !game)}
      <p class="machine-message">{t(lang, "error")}</p>
    {:else if !game || !gameName || !version}
      <p class="machine-message">{t(lang, "loading")}</p>
    {:else}
      <p class="page-meta machine-message">{t(lang, "game")} <strong><Localized text={gameName} /></strong></p>
      {#if mappings.length === 0}<p class="machine-message">{t(lang, "empty")}</p>{/if}
    {/if}
  </div>
  {#if !failed && game && version && mappings.length}
    <ul class="mapping-list" class:move-mappings={kind === "move"} role="list">
      {#each mappings as mapping (mapping.id)}
        <li class:item-mapping={kind === "item"}>
          {#if kind === "move"}
            <a class="resource-link machine-link" href={resolve(`${lang}/item/${mapping.item.id}/?${new URLSearchParams({ version })}` as PathnameWithSearchOrHash)}>
              <ItemIcon identifier={mapping.item.identifier} /><span><Localized text={mapping.item.name} /></span>
            </a>
          {:else}
            {@const learners = data.pokemon.filter((entry) => mapping.pokemonIds.includes(entry.pokemonId))}
            <a class="resource-link taught-move" href={resolve(`${lang}/move/${mapping.move.id}/?${new URLSearchParams({ version })}` as PathnameWithSearchOrHash)}>
              <MoveIcon typeId={mapping.move.typeId} /><span><Localized text={mapping.move.name} /></span>
            </a>
            <details class="page-disclosure learner-details">
              <summary id={`${id}-learners-${mapping.id}`}>
                {t(lang, "learners")} <span>({learners.length})</span>
              </summary>
              {#if learners.length === 0}
                <p class="page-meta">{t(lang, "noLearners")}</p>
              {:else}
                <div class="learner-region" role="region" aria-labelledby={`${id}-learners-${mapping.id}`} use:scrollable>
                <ul class="pokemon-list" role="list">
                  {#each learners as pokemon (pokemon.pokemonId)}
                    <li>
                      <a href={resolve(pokemonHref(lang, pokemon.speciesId, { version, form: pokemon.form }).slice(1) as PathnameWithSearchOrHash)}>
                        <PokemonIcon speciesId={pokemon.speciesId} /><span><Localized text={pokemon.name} /></span>
                      </a>
                    </li>
                  {/each}
                </ul>
                </div>
              {/if}
              {#if mapping.missingIntroduction > 0}
                <p class="page-meta">{t(lang, "sourceGap", { count: mapping.missingIntroduction })}</p>
              {/if}
            </details>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <details class="page-disclosure machine-scope">
    <summary>{catalogueText(lang, "aboutList")}</summary>
    <p>{t(lang, "scope")}</p>
  </details>
</section>

<style>
  .machines { background: var(--surface); }
  h2 { margin: 0; padding: var(--data-padding); border-block-end: var(--border-width) solid var(--border); background: var(--surface-muted); font-size: 1.25rem; }
  .machine-message { margin: 0; padding: var(--data-padding); font-size: 0.875rem; }
  .machine-message + .machine-message { padding-block-start: 0; }
  .machine-message strong { color: var(--page-text); }
  .mapping-list { display: grid; list-style: none; padding: 0; margin: 0; border-block-start: var(--border-width) solid var(--border); }
  .mapping-list > li { min-width: 0; }
  .item-mapping { padding: var(--data-padding); }
  .item-mapping + .item-mapping { border-block-start: var(--border-width) solid var(--border); }
  .move-mappings { grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr)); gap: 0 0.75rem; padding-inline: 0.75rem; }
  .resource-link { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; max-width: 100%; overflow-wrap: anywhere; font-weight: 600; }
  .resource-link > span, .pokemon-list a > span { min-width: 0; }
  .machine-link { display: flex; height: 100%; padding-inline: 0.25rem; text-decoration: none; }
  .machine-link:is(:hover, :focus-visible) { background: var(--accent-soft); text-decoration: underline; text-underline-offset: 0.2em; }
  .taught-move { font-size: 1.0625rem; }
  .learner-details { border-block-start: var(--border-width) solid var(--border); }
  .learner-details summary { color: var(--page-text); font-size: 1rem; }
  .learner-details summary span { color: var(--muted); font-variant-numeric: tabular-nums; }
  .learner-region { max-height: min(24rem, 55dvh); overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
  .pokemon-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr)); gap: 0 0.75rem; margin: 0; padding: 0; list-style: none; }
  .pokemon-list li { min-width: 0; }
  .pokemon-list a { display: flex; align-items: center; gap: 0.375rem; min-height: 2.75rem; height: 100%; padding-inline: 0.25rem; border-block-end: var(--border-width) solid var(--border); font-size: 0.875rem; font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
  .pokemon-list a:is(:hover, :focus-visible) { background: var(--accent-soft); text-decoration: underline; text-underline-offset: 0.2em; }
  .machines .machine-scope { padding: 0.25rem 0.75rem; border-block-start: var(--border-width) solid var(--border); }
  .machine-scope p { margin: 0 0 0.5rem; }
</style>
