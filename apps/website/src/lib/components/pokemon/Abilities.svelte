<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { LinkPreview } from "bits-ui";
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { reasonText, t } from "#lib/i18n/pokemon.ts";
  import AbilityIcon from "../AbilityIcon.svelte";
  import Localized from "./Localized.svelte";

  let {
    lang,
    abilities,
    games,
  }: {
    lang: Language;
    abilities: ResolvedPokemon["abilities"];
    /** Localized names of the selected version group's games. */
    games: string;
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
          <LinkPreview.Root openDelay={150} closeDelay={250}>
            <LinkPreview.Trigger>
              {#snippet child({ props })}
                {@const { role: _role, ...linkProps } = props}
                <a
                  {...linkProps}
                  class="ability-link"
                  href={resolve(
                    `${lang}/ability/${ability.id}/${versionQuery}` as PathnameWithSearchOrHash,
                  )}
                >
                  <AbilityIcon />
                  <span class="ability-name"><Localized text={ability.name} /></span>
                  {#if ability.isHidden}<small class="hidden-ability">{t(lang, "abilities.hidden")}</small>{/if}
                </a>
              {/snippet}
            </LinkPreview.Trigger>
            <LinkPreview.Portal>
              <LinkPreview.Content class="ability-preview" side="bottom" align="start" sideOffset={8} collisionPadding={12}>
                <div class="ability-preview-heading">
                  <AbilityIcon />
                  <span><Localized text={ability.name} /></span>
                </div>
                <p class="ability-preview-description">
                  {#if ability.flavorText.status === "available"}
                    <Localized text={ability.flavorText.value} />
                  {:else}
                    {reasonText(lang, ability.flavorText.reason)}
                  {/if}
                </p>
                <p class="ability-preview-scope">{games}</p>
              </LinkPreview.Content>
            </LinkPreview.Portal>
          </LinkPreview.Root>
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

  .ability-list .ability-link:any-link {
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

  .ability-list .ability-link:is(:hover, :focus-visible) {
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

  :global(.ability-preview) {
    z-index: 60;
    width: min(22rem, calc(100vw - 1.5rem));
    max-height: var(--bits-floating-available-height, calc(100dvh - 1.5rem));
    overflow-y: auto;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface);
    color: var(--page-text);
  }
  .ability-preview-heading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border-block-end: var(--border-width) solid var(--border);
    background: var(--surface-muted);
    font: 1rem / 1.25 var(--font-display);
    overflow-wrap: anywhere;
  }
  .ability-preview-description {
    margin: 0;
    padding: 0.625rem 0.75rem 0.25rem;
    font-size: 0.875rem;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .ability-preview-scope {
    margin: 0;
    padding: 0 0.75rem 0.625rem;
    color: var(--muted);
    font-size: var(--data-label-size);
    overflow-wrap: anywhere;
  }
</style>
