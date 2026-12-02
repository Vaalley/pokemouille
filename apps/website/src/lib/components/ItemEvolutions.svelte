<script lang="ts">
  import { onMount } from "svelte";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../packages/pokemon-data/src/localization.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import Evolution from "#lib/components/pokemon/Evolution.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { getGames } from "#lib/data/loader.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as catalogueText } from "#lib/i18n/catalogues.ts";
  import { t } from "#lib/i18n/item.ts";
  import { localizeVersion } from "#lib/i18n/pokemon.ts";
  import type { ItemEvolutionData } from "#lib/server/item-evolutions.ts";

  let { lang, data }: { lang: Language; data: ItemEvolutionData } = $props();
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
</script>

<section class="page-panel item-evolutions" id="item-evolutions" aria-labelledby={`${id}-heading`}>
  <h2 id={`${id}-heading`}>{t(lang, "evolution.heading")}</h2>
  {#if data.chains.length === 0}
    <p class="evolution-message">{t(lang, "evolution.empty")}</p>
  {:else if failed || (games && version && !game)}
    <p class="evolution-message" role="alert">{t(lang, "evolution.error")}</p>
  {:else if !game || !gameName || !version}
    <p class="evolution-message" role="status">{t(lang, "evolution.loading")}</p>
  {:else}
    <p class="page-meta evolution-message">{t(lang, "evolution.context")} <strong><Localized text={gameName} /></strong></p>
    <div class="evolution-families">
    {#each data.chains as entry, index (entry.key)}
      <details class="page-disclosure evolution-family" open={index === 0}>
        <summary>
          {#each entry.chain.nodes as node, nodeIndex (node.speciesId)}
            {#if nodeIndex > 0}{" / "}{/if}<Localized text={localize(node.names, lang, node.identifier)} />
          {/each}
        </summary>
        <div class="family-body">
      <Evolution
        {lang}
        chain={entry.chain}
        forms={entry.forms}
        references={data.references}
        loading={false}
        failed={false}
        hasChain={true}
        speciesId={0}
        formId={null}
        {version}
        generationId={game.group.generationId}
        game={gameName.text}
        embedded
        methodsOpen
      />
        </div>
      </details>
    {/each}
    </div>
  {/if}
  <details class="page-disclosure evolution-scope">
    <summary>{catalogueText(lang, "aboutList")}</summary>
    <p>{t(lang, "evolution.scope")}</p>
  </details>
</section>

<style>
  .item-evolutions { background: var(--surface); }
  h2 { margin: 0; padding: var(--data-padding); border-block-end: var(--border-width) solid var(--border); background: var(--surface-muted); font-size: 1.25rem; }
  .evolution-message { margin: 0; padding: var(--data-padding); font-size: 0.875rem; }
  .evolution-message strong { color: var(--page-text); }
  .evolution-families { display: grid; }
  .item-evolutions :is(.evolution-family, .evolution-scope) { min-width: 0; padding: 0.25rem 0.75rem; border-block-start: var(--border-width) solid var(--border); }
  .evolution-family > summary { color: var(--page-text); font-size: 1rem; overflow-wrap: anywhere; }
  .evolution-family[open] > summary { margin-block-end: 0.375rem; }
  .family-body { min-width: 0; padding-block-end: 0.5rem; }
  .evolution-scope p { margin: 0 0 0.5rem; }
</style>
