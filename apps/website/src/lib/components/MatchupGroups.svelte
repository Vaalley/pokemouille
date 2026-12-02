<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { typesHref } from "#lib/data/type-selection.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import type { LocalizedText } from "../../../../../packages/pokemon-data/src/index.ts";
  import TypeBadge from "./TypeBadge.svelte";

  let { groups, name, heading, none, lang, version }: {
    groups: { label: string; rows: { typeId: number; multiplier: number }[] }[];
    name: (typeId: number) => LocalizedText;
    heading: "h2" | "h3" | "h4";
    none: string;
    lang: Language;
    version: string;
  } = $props();
</script>

<div class="groups">
  {#each groups as group (group.label)}
    <section aria-label={group.label}>
      <svelte:element this={heading}>{group.label}</svelte:element>
      {#if group.rows.length}
        <ul role="list">
          {#each group.rows as row (row.typeId)}
            <li>
              <a class="matchup-chip" href={resolve(typesHref(lang, [row.typeId], version) as PathnameWithSearchOrHash)}>
                <TypeBadge typeId={row.typeId} name={name(row.typeId)} linked={false} />
                <strong data-multiplier={row.multiplier}>×{row.multiplier}</strong>
              </a>
            </li>
          {/each}
        </ul>
      {:else}<p>{none}</p>{/if}
    </section>
  {/each}
</div>

<style>
  .groups { border: var(--border-width) solid var(--border-strong); }
  section { min-width: 0; padding: var(--data-padding); }
  section + section { border-block-start: var(--border-width) solid var(--border); }
  :is(h2, h3, h4) { margin: 0 0 0.375rem; font-size: var(--data-label-size); font-weight: 600; }
  ul { display: flex; flex-wrap: wrap; gap: 0.25rem 0.375rem; padding: 0; margin: 0; list-style: none; }
  li { min-width: 0; max-width: 100%; }
  .matchup-chip:any-link {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2.5rem;
    padding: 0.25rem 0.5rem;
    border: var(--border-width) solid var(--border-strong);
    color: var(--page-text);
    text-decoration: none;
  }
  .matchup-chip:is(:hover, :focus-visible) { border-color: var(--accent); background: var(--accent-soft); }
  .matchup-chip :global(.type-badge) { padding: 0; border: 0; background: transparent; }
  strong { font-size: var(--data-label-size); font-variant-numeric: tabular-nums; white-space: nowrap; }
  strong[data-multiplier="0"] { color: var(--muted); }
  strong[data-multiplier="0.25"] { color: light-dark(#1b502e, #68b67a); }
  strong[data-multiplier="0.5"] { color: light-dark(#39783f, #a3e6a1); }
  strong[data-multiplier="2"] { color: light-dark(#994d1d, #ffa56b); }
  strong[data-multiplier="4"] { color: light-dark(#aa3434, #f47c78); }
  p { margin: 0; color: var(--muted); font-size: var(--data-label-size); }
</style>
