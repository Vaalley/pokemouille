<script lang="ts">
  import { Dialog } from "bits-ui";
  import { resolve } from "$app/paths";
  import type { Snippet } from "svelte";
  import type { LocalizedText, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as breeding } from "#lib/i18n/breeding.ts";
  import { normalizeFlavorText } from "#lib/data/pokemon-history.ts";
  import { messageKey, t } from "#lib/i18n/pokemon.ts";
  import { t as dex } from "#lib/i18n/regional-dex.ts";
  import Localized from "./Localized.svelte";
  import Cries from "./Cries.svelte";

  let {
    lang,
    speciesId,
    name,
    genus,
    generationId,
    isLegendary,
    isMythical,
    formName,
    artwork,
    pokemon,
    identityKey,
    types,
    stats,
    abilities,
    form,
    calculations,
    game,
  }: {
    lang: Language;
    speciesId: number;
    name: LocalizedText;
    genus: LocalizedText | null;
    generationId: number;
    isLegendary: boolean;
    isMythical: boolean;
    /** Selected non-default form, once the game context has resolved. */
    formName: LocalizedText | null;
    /** Form artwork URL; `undefined` until the game/form context has resolved. */
    artwork: string | null | undefined;
    pokemon: ResolvedPokemon | null;
    /** Current species/form URL identity, including while its data is loading. */
    identityKey: string;
    types?: Snippet;
    stats?: Snippet;
    abilities?: Snippet;
    form?: Snippet;
    calculations?: Snippet;
    game: string;
  } = $props();
  let failedArtwork = $state<string | null>(null);
  let failedShinyArtwork = $state<string | null>(null);
  let shinyIdentity = $state<string | null>(null);
  const shinyArtwork = $derived.by(() => {
    const sprites = pokemon?.speciesId === speciesId ? pokemon.media.sprites : null;
    if (!artwork || !sprites || typeof sprites !== "object" || !("other" in sprites)) return null;
    const other = sprites.other;
    if (!other || typeof other !== "object" || !("official-artwork" in other)) return null;
    const official = other["official-artwork"];
    if (!official || typeof official !== "object" || !("front_shiny" in official)) return null;
    const url = official.front_shiny;
    return typeof url === "string" && url && url !== artwork && url !== failedShinyArtwork ? url : null;
  });
  const showingShiny = $derived(shinyArtwork !== null && shinyIdentity === identityKey);
  const displayedArtwork = $derived(showingShiny ? shinyArtwork : artwork);
  const metres = $derived(new Intl.NumberFormat(lang, { style: "unit", unit: "meter", maximumFractionDigits: 1 }));
  const kilograms = $derived(new Intl.NumberFormat(lang, { style: "unit", unit: "kilogram", maximumFractionDigits: 1 }));
  const percent = $derived(new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }));
  const integer = $derived(new Intl.NumberFormat(lang));
  const regionalNumbers = $derived(
    pokemon?.speciesId === speciesId && pokemon.regionalDexNumbers.status === "available"
      ? pokemon.regionalDexNumbers.value
      : null,
  );
  const entry = $derived.by(() => {
    const value = pokemon?.flavorText;
    return value?.status === "available"
      ? { ...value.value, text: normalizeFlavorText(value.value.text, value.value.sourceLanguageId) }
      : null;
  });
</script>

<header class="identity">
  <div class="profile">
    <div class="name-line">
      <h1><Localized text={name} /></h1>
      <span class="dex-number" title={t(lang, "identity.number")}>
        {t(lang, "identity.numberValue", { number: String(speciesId).padStart(4, "0") })}
      </span>
      {#if isMythical || isLegendary}
        <span class="identity-rarity">
          {t(lang, isMythical ? "facts.mythical" : "facts.legendary")}
        </span>
      {/if}
    </div>
    <p class="identity-facts">
      {t(lang, "identity.introducedGeneration", { number: generationId })}{#if genus}
        <span class="identity-separator" aria-hidden="true">·</span><Localized text={genus} />
      {/if}
    </p>
    {@render form?.()}

    <div class="profile-media">
      <figure class="visual">
        {#if displayedArtwork && displayedArtwork !== failedArtwork}
          {@const image = displayedArtwork}
          {#snippet artworkImage()}
            <img
              src={image}
              alt={t(lang, "sprites.alt", { name: (formName ?? name).text, view: t(lang, showingShiny ? "sprites.shinyArtwork" : "sprites.official") })}
              width="400"
              height="400"
              title={shinyArtwork ? undefined : t(lang, "identity.artworkNote")}
              onerror={() => {
                if (image === shinyArtwork) failedShinyArtwork = image;
                else failedArtwork = image;
              }}
            />
          {/snippet}
          {#if shinyArtwork}
            <button
              class="shiny-toggle"
              type="button"
              aria-pressed={showingShiny}
              aria-label={t(lang, "sprites.alt", { name: (formName ?? name).text, view: t(lang, "sprites.shinyArtwork") })}
              onclick={() => { shinyIdentity = showingShiny ? null : identityKey; }}
            >
              {@render artworkImage()}
            </button>
          {:else}
            {@render artworkImage()}
          {/if}
        {:else if artwork !== undefined}
          <figcaption class="note" aria-live="polite">{t(lang, "sprites.mainMissing")}</figcaption>
        {/if}
      </figure>

      {#key `${identityKey}:${pokemon?.pokemonId}:${pokemon?.formId}`}
        {#if pokemon && pokemon.speciesId === speciesId}
          <Cries {lang} cries={pokemon.cries} />
        {/if}
      {/key}
    </div>
    {#if entry}
      <figure class="dex-entry">
        <blockquote><p><Localized text={entry} /></p></blockquote>
        <figcaption>{t(lang, "dex.source", { game })}</figcaption>
      </figure>
    {/if}
  </div>

  <div class="summary">
    {@render types?.()}
    {#if pokemon?.physical.status === "available"}
      {@const value = pokemon.physical.value}
      <dl class="quick-facts">
        <div><dt>{t(lang, "facts.height")}</dt><dd>{metres.format(value.height / 10)}</dd></div>
        <div><dt>{t(lang, "facts.weight")}</dt><dd>{kilograms.format(value.weight / 10)}</dd></div>
      </dl>
    {/if}
    {#if pokemon && (pokemon.physical.status === "available" || pokemon.speciesFacts.status === "available" || pokemon.eggGroups.status === "available" || regionalNumbers?.length)}
      {#key identityKey}
        <Dialog.Root>
          <Dialog.Trigger class="raw-facts-trigger">{t(lang, "facts.moreData")}</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay />
            <Dialog.Content class="raw-facts-dialog">
              <div class="raw-facts-header">
                <Dialog.Title>{t(lang, "facts.moreData")}</Dialog.Title>
                <Dialog.Close>{t(lang, "facts.close")}</Dialog.Close>
              </div>
              {#if pokemon.physical.status === "available" || pokemon.speciesFacts.status === "available" || pokemon.eggGroups.status === "available"}
                <Dialog.Description class="raw-facts-scope">{t(lang, "scope.current")}</Dialog.Description>
              {/if}
              <dl class="raw-facts-list">
                {#if pokemon.physical.status === "available"}
                  {@const experience = pokemon.physical.value.baseExperience}
                  <div><dt>{t(lang, "facts.baseExperience")}</dt><dd>{experience == null ? t(lang, "value.notRecorded") : integer.format(experience)}</dd></div>
                {/if}
                {#if pokemon.speciesFacts.status === "available"}
                  {@const value = pokemon.speciesFacts.value}
                  <div>
                    <dt>{t(lang, "facts.gender")}</dt>
                    <dd>{value.genderRate < 0 ? t(lang, "facts.genderless") : t(lang, "facts.genderSplit", {
                      female: percent.format(value.genderRate / 8),
                      male: percent.format(1 - value.genderRate / 8),
                    })}</dd>
                  </div>
                  <div><dt>{t(lang, "facts.captureRate")}</dt><dd>{integer.format(value.captureRate)}</dd></div>
                  <div><dt>{t(lang, "facts.baseHappiness")}</dt><dd>{value.baseHappiness == null ? t(lang, "value.notRecorded") : integer.format(value.baseHappiness)}</dd></div>
                  {#each Object.entries(value.sourceFacts) as [key, fact] (key)}
                    {@const label = messageKey(`facts.source.${key}`)}
                    <div>
                      <dt>{#if label}{t(lang, label)}{:else}<code>{key}</code>{/if}</dt>
                      <dd>{fact === null ? t(lang, "value.notRecorded")
                        : typeof fact === "boolean" ? t(lang, fact ? "value.yes" : "value.no")
                        : typeof fact === "number" ? integer.format(fact)
                        : fact}</dd>
                    </div>
                  {/each}
                {/if}
                <div>
                  <dt>{breeding(lang, "index")}</dt>
                  <dd>
                    {#if pokemon.eggGroups.status === "available"}
                      {@const query = new URLSearchParams({ version: pokemon.context.version })}
                      {#each pokemon.eggGroups.value.groups as group, index (group.id)}
                        {#if index > 0}<span aria-hidden="true"> · </span>{/if}
                        <a href={`${resolve("/[lang]/egg-group/[id]", { lang, id: String(group.id) })}?${query}`}><Localized text={group.name} /></a>
                      {/each}
                    {:else}
                      {t(lang, "value.notRecorded")}
                    {/if}
                  </dd>
                </div>
              </dl>
              {@render calculations?.()}
              {#if regionalNumbers?.length}
                <h3 class="raw-facts-heading">{dex(lang, "recordedNumbers", { game })}</h3>
                <dl class="raw-facts-list">
                  {#each regionalNumbers as regional (regional.pokedexId)}
                    <div>
                      <dt><Localized text={regional.name} /></dt>
                      <dd>{t(lang, "identity.numberValue", { number: String(regional.number).padStart(3, "0") })}</dd>
                    </div>
                  {/each}
                </dl>
              {/if}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      {/key}
    {/if}
    {@render stats?.()}
    {@render abilities?.()}
  </div>
</header>

<style>
  .identity {
    display: grid;
    grid-template-columns: minmax(0, min(52%, 28rem)) minmax(0, 1fr);
    gap: clamp(1.5rem, 3vw, 2rem);
    padding-block: clamp(1rem, 3vw, 2rem);
  }

  .name-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
  }

  h1 { margin: 0; font: 400 clamp(2rem, 4vw, 3rem) / 1.08 var(--font-display); }
  .dex-number { font-family: var(--font-display); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dex-number, .identity-rarity, .identity-facts, figcaption { color: var(--muted); }
  .identity-facts { margin: 0.5rem 0; }
  .identity-separator { margin-inline: 0.35em; }
  .profile-media { max-width: 25rem; }
  .visual { margin: 0.75rem 0; }
  .visual img { display: block; width: 100%; height: auto; }
  .visual .shiny-toggle {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='-2 -2 24 24'%3E%3Cpath fill='%23ffd766' stroke='%23733d16' stroke-width='1.5' stroke-linejoin='round' d='M8 1l1.8 5.2L15 8l-5.2 1.8L8 15 6.2 9.8 1 8l5.2-1.8L8 1Zm7 10 1.1 3 2.9 1-2.9 1-1.1 3-1.1-3-2.9-1 2.9-1 1.1-3Z'/%3E%3C/svg%3E") 10 10, pointer;
  }
  .dex-entry { margin: 1rem 0 0; }
  .dex-entry blockquote, .dex-entry p { margin: 0; }
  .dex-entry figcaption { margin-top: 0.4rem; font-size: var(--data-label-size); }

  .summary { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 1rem; }
  .quick-facts { display: flex; flex-wrap: wrap; gap: 0.375rem 1rem; margin: 0; font-size: 0.875rem; }
  .quick-facts div { display: flex; flex-wrap: wrap; gap: 0 0.35rem; }
  .quick-facts dt { color: var(--muted); }
  .quick-facts dd { margin: 0; font-variant-numeric: tabular-nums; }

  .summary :global(.raw-facts-trigger),
  .raw-facts-header :global([data-dialog-close]) { padding: 0.375rem 0.625rem; }
  .summary :global(.raw-facts-trigger) { justify-self: start; font-size: 0.875rem; }
  :global(.raw-facts-dialog[data-dialog-content]) {
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(28rem, calc(100vw - 2rem));
    padding: 1rem;
    overflow: auto;
    overflow-wrap: anywhere;
    border-radius: 0;
  }
  .raw-facts-header { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
  .raw-facts-header :global([data-dialog-title]) { margin: 0; font-size: 1.125rem; }
  :global(.raw-facts-scope) { margin: 0.5rem 0 1rem; font-size: 0.875rem; color: var(--muted); }
  :global(.raw-facts-dialog .raw-facts-heading) { margin: 1rem 0 0.375rem; font-size: 0.875rem; }
  :global(.raw-facts-dialog .raw-facts-list) { margin: 0; font-size: 0.875rem; }
  :global(.raw-facts-dialog .raw-facts-list > div) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.75rem;
    padding-block: 0.45rem;
    border-block-start: var(--border-width) solid var(--border);
  }
  :global(.raw-facts-dialog .raw-facts-list dt) { color: var(--muted); }
  :global(.raw-facts-dialog .raw-facts-list dd) { margin: 0; text-align: end; font-variant-numeric: tabular-nums; }

  @media (max-width: 42rem) {
    .identity { grid-template-columns: minmax(0, 1fr); }
    .profile-media { max-width: 20rem; margin-inline: auto; }
  }
</style>
