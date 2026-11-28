<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { LinkPreview } from "bits-ui";
  import type { ReferenceData, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import { defensiveMatchups } from "#lib/data/type-matchups.ts";
  import { typesHref } from "#lib/data/type-selection.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as site } from "#lib/i18n/messages.ts";
  import { reasonText, t } from "#lib/i18n/pokemon.ts";
  import { t as typeText } from "#lib/i18n/types.ts";

  let { lang, types, generationId, referenceTypes }: {
    lang: Language;
    types: ResolvedPokemon["types"];
    generationId: number;
    referenceTypes: ReferenceData["types"];
  } = $props();
  const selectedVersion = getSelectedVersion();
  const defendingTypes = $derived(types.status === "available" ? types.value.map((type) => type.id) : []);
  const matchups = $derived(defensiveMatchups(defendingTypes, generationId));
  const groups = $derived([
    {
      label: typeText(lang, "weaknesses"),
      rows: matchups?.filter((row) => row.multiplier > 1).sort((a, b) => b.multiplier - a.multiplier) ?? [],
    },
    {
      label: typeText(lang, "resistances"),
      rows: matchups?.filter((row) => row.multiplier > 0 && row.multiplier < 1).sort((a, b) => a.multiplier - b.multiplier) ?? [],
    },
    { label: typeText(lang, "immunities"), rows: matchups?.filter((row) => row.multiplier === 0) ?? [] },
  ]);
  function typeName(typeId: number) {
    const type = referenceTypes.find((row) => row.id === typeId);
    return localize(type?.names ?? [], lang, type?.identifier ?? String(typeId));
  }
</script>

<section aria-labelledby="types-heading">
  <h2 id="types-heading" class="visually-hidden">{t(lang, "types.heading")}</h2>
  {#if types.status === "available"}
    <LinkPreview.Root openDelay={150} closeDelay={250}>
      <LinkPreview.Trigger>
        {#snippet child({ props })}
          <a {...props} class="types" href={resolve(typesHref(lang, defendingTypes, selectedVersion()) as PathnameWithSearchOrHash)}>
            {#each types.value as type, index (type.slot)}
              {#if index > 0}<span class="joiner">&amp;</span>{/if}
              <TypeBadge typeId={type.id} name={type.name} linked={false} />
            {/each}
          </a>
        {/snippet}
      </LinkPreview.Trigger>
      <LinkPreview.Portal>
        <LinkPreview.Content class="type-matchups" side="bottom" align="start" sideOffset={8} collisionPadding={12}>
          <header class="matchup-heading">
            <h3>{typeText(lang, "defensive")}</h3>
            <span>{site(lang, "game.generationShort", { number: generationId })}</span>
          </header>
          {#if matchups}
            {#each groups as group (group.label)}
              <div class="matchup-group">
                <h4>{group.label}</h4>
                {#if group.rows.length}
                  <ul>
                    {#each group.rows as row (row.typeId)}
                      <li>
                        <a class="matchup-chip" href={resolve(typesHref(lang, [row.typeId], selectedVersion()) as PathnameWithSearchOrHash)}>
                          <TypeBadge typeId={row.typeId} name={typeName(row.typeId)} linked={false} />
                          <strong data-multiplier={row.multiplier}>×{row.multiplier}</strong>
                        </a>
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <p>{typeText(lang, "none")}</p>
                {/if}
              </div>
            {/each}
          {:else}
            <p class="matchup-unavailable">{typeText(lang, "unavailable")}</p>
          {/if}
        </LinkPreview.Content>
      </LinkPreview.Portal>
    </LinkPreview.Root>
  {:else}
    <p>{reasonText(lang, types.reason)}</p>
  {/if}
</section>

<style>
  .types {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.375rem;
    padding-inline: 0.625rem;
    min-height: 2.75rem;
    border: var(--border-width) solid var(--border-strong);
    color: var(--page-text);
    text-decoration: none;
  }
  .types :global(.type-badge[data-type]) {
    padding-inline: 0;
    border: 0;
    background: transparent;
  }
  .types :global(.type-badge[data-type] img) { filter: none; }
  .types:hover,
  .types[data-state="open"] { background: var(--accent-soft); }
  .types:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
  .joiner { color: var(--muted); }

  :global(.type-matchups) {
    z-index: 60;
    width: min(27rem, calc(100vw - 1.5rem));
    max-height: min(38rem, var(--bits-floating-available-height, calc(100dvh - 1.5rem)));
    overflow-y: auto;
    overscroll-behavior: contain;
    border-radius: 0;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface);
    color: var(--page-text);
  }

  .matchup-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
    padding: 0.625rem 0.75rem;
    border-block-end: var(--border-width) solid var(--border);
    font: 1rem / 1.25 var(--font-display);
  }
  .matchup-heading h3 { margin: 0; font: inherit; }
  .matchup-heading span { color: var(--muted); }
  .matchup-group { padding: 0.5rem 0.75rem; }
  .matchup-group + .matchup-group { border-block-start: var(--border-width) solid var(--border); }
  .matchup-group h4 { margin: 0 0 0.375rem; font-size: 0.8125rem; }
  .matchup-group ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .matchup-group li { min-width: 0; max-width: 100%; }
  .matchup-chip:any-link {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2rem;
    padding: 0.125rem 0.375rem;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface-muted);
    color: var(--page-text);
    font-size: var(--data-label-size);
    text-decoration: none;
  }
  .matchup-chip:is(:hover, :focus-visible) { border-color: var(--page-text); }
  .matchup-chip :global(.type-badge) { padding: 0; border: 0; background: transparent; }
  .matchup-chip strong { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .matchup-chip strong[data-multiplier="0"] { color: var(--muted); }
  .matchup-chip strong[data-multiplier="0.25"] { color: light-dark(#1b502e, #68b67a); }
  .matchup-chip strong[data-multiplier="0.5"] { color: light-dark(#39783f, #a3e6a1); }
  .matchup-chip strong[data-multiplier="2"] { color: light-dark(#994d1d, #ffa56b); }
  .matchup-chip strong[data-multiplier="4"] { color: light-dark(#aa3434, #f47c78); }
  .matchup-group p, .matchup-unavailable {
    margin: 0;
    color: var(--muted);
    font-size: var(--data-label-size);
  }
  .matchup-unavailable { padding: 0.5rem 0.75rem; }
</style>
