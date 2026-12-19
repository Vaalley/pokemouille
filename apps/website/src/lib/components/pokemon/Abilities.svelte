<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { resolveAbilityDescription } from "../../../../../../packages/pokemon-data/src/resolve.ts";
  import { getAbilityDescriptions } from "#lib/data/loader.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { reasonText, t } from "#lib/i18n/pokemon.ts";
  import AbilityIcon from "../AbilityIcon.svelte";
  import Localized from "./Localized.svelte";
  import ResourceLinkPreview from "./ResourceLinkPreview.svelte";

  let {
    lang,
    abilities,
    versionGroupId,
  }: {
    lang: Language;
    abilities: ResolvedPokemon["abilities"];
    versionGroupId: number;
  } = $props();

  const versionQuery = $derived.by(() => {
    const version = page.url.searchParams.get("version");
    return version === null ? "" : `?${new URLSearchParams({ version })}`;
  });
</script>

<section class="overview-abilities" aria-labelledby="abilities-heading">
  <h2 id="abilities-heading">{t(lang, "abilities.heading")}</h2>
  {#if abilities.status === "available"}
    <ul class="ability-list">
      {#each abilities.value as ability (ability.slot)}
        <li>
          <ResourceLinkPreview
            href={resolve(`${lang}/ability/${ability.id}/${versionQuery}` as PathnameWithSearchOrHash)}
            class="ability-link"
          >
            <AbilityIcon />
            <span class="ability-name"><Localized text={ability.name} /></span>
            {#if ability.isHidden}<small class="hidden-ability">{t(lang, "abilities.hidden")}</small>{/if}
            {#snippet heading()}
              <AbilityIcon />
              <span><Localized text={ability.name} /></span>
            {/snippet}
            {#snippet description()}
              {#await getAbilityDescriptions(ability.id)}
                {t(lang, "abilities.loadingDescription")}
              {:then descriptions}
                {const { flavorText } = $derived(resolveAbilityDescription(descriptions, lang, versionGroupId))}
                {#if flavorText.status === "available"}
                  <Localized text={flavorText.value} />
                {:else}
                  {reasonText(lang, flavorText.reason)}
                {/if}
              {:catch}
                {t(lang, "abilities.descriptionError")}
              {/await}
            {/snippet}
          </ResourceLinkPreview>
        </li>
      {/each}
    </ul>
  {:else}
    <p>{reasonText(lang, abilities.reason)}</p>
  {/if}
</section>

<style>
  .overview-abilities { margin-block-start: 1rem; }
  .overview-abilities h2 { margin: 0 0 0.5rem; }

  .ability-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .ability-list li { min-width: 0; max-width: 100%; }

  .ability-list :global(.ability-link:any-link) {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem 0.5rem;
    min-height: 2.75rem;
    padding: 0.375rem 0.625rem;
    border: var(--border-width) solid var(--border-strong);
    color: var(--page-text);
    font-size: 0.875rem;
    text-decoration: none;
  }

  .ability-list :global(.ability-link:is(:hover, :focus-visible)) {
    border-color: var(--page-text);
    background: var(--surface-muted);
  }

  .ability-name { font-weight: 600; overflow-wrap: anywhere; }
  .hidden-ability {
    padding-inline-start: 0.5rem;
    border-inline-start: var(--border-width) solid var(--border-strong);
    color: var(--muted);
    font-size: var(--data-label-size);
  }
</style>
