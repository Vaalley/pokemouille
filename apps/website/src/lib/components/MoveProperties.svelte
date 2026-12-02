<script lang="ts">
  import type { Language, NamedResource } from "../../../../../packages/pokemon-data/src/index.ts";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { buildMoveProperties, type BattleMove } from "#lib/data/move-properties.ts";
  import { t } from "#lib/i18n/move-properties.ts";

  let { lang, move, stats }: { lang: Language; move: BattleMove; stats: NamedResource[] } = $props();
  const id = $props.id();
  const properties = $derived(buildMoveProperties(move, stats, lang));
</script>

<section class="page-panel mechanics" aria-labelledby={`${id}-heading`}>
  <h2 id={`${id}-heading`}>{t(lang, "heading")}</h2>
  <div class="mechanic-core">
    <div>
      <h3>{t(lang, "target")}</h3>
      <p>{#if properties.target}<Localized text={properties.target} />{:else}{t(lang, "missing")}{/if}</p>
    </div>
    <div>
      <h3>{t(lang, "stats")}</h3>
      {#if properties.statChanges.length}
        <dl class="properties">
          {#each properties.statChanges as change (change.id)}
            <dt><Localized text={change.name} /></dt>
            <dd>{change.stages}</dd>
          {/each}
        </dl>
      {:else}
        <p>{t(lang, "noStats")}</p>
      {/if}
    </div>
  </div>

  <div class="mechanic-group">
    <h3>{t(lang, "flags")}</h3>
    {#if properties.flags.length}
      <ul class="flag-list" role="list">
        {#each properties.flags as flag}<li><Localized text={flag} /></li>{/each}
      </ul>
    {:else}
      <p>{t(lang, "noFlags")}</p>
    {/if}
  </div>

  <details class="page-disclosure metadata-details">
    <summary>{t(lang, "metadata")}</summary>
    {#if properties.metadata}
      <dl class="properties">
        <dt>{t(lang, "category")}</dt>
        <dd>{#if properties.metadata.category}<Localized text={properties.metadata.category} />{:else}{t(lang, "missing")}{/if}</dd>
        <dt>{t(lang, "ailment")}</dt>
        <dd>{#if properties.metadata.ailment}<Localized text={properties.metadata.ailment} />{:else}{t(lang, "missing")}{/if}</dd>
        {#each properties.metadata.rows as row (row.key)}
          <dt>{t(lang, row.key)}</dt><dd>{row.value}</dd>
        {/each}
      </dl>
      <p class="page-meta">{t(lang, "chanceNote")}</p>
      <details class="page-disclosure metadata-raw">
        <summary>{t(lang, "raw")}</summary>
        <div class="raw-content">
          <p class="page-meta">{t(lang, "rawNote")}</p>
          <dl class="properties">
            {#each properties.metadata.allRows as row (row.key)}
              <dt>{t(lang, row.key)}</dt><dd>{row.value}</dd>
            {/each}
          </dl>
        </div>
      </details>
    {:else}
      <p>{t(lang, "missingMetadata")}</p>
    {/if}
  </details>
  <p class="page-meta properties-scope">{t(lang, "scope")}</p>
</section>

<style>
  .mechanics { background: var(--surface); }
  h2 { margin: 0; padding: var(--data-padding); background: var(--surface-muted); font-size: 1.25rem; }
  .mechanic-core { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: var(--border-width); background: var(--border); border-block-start: var(--border-width) solid var(--border); }
  .mechanic-core > div { min-width: 0; padding: var(--data-padding); background: var(--surface); }
  .mechanic-group { padding: var(--data-padding); border-block-start: var(--border-width) solid var(--border); }
  h3 { margin: 0 0 0.25rem; font: 1rem / 1.25 var(--font-display); }
  .mechanic-core p, .mechanic-group p { margin: 0; overflow-wrap: anywhere; }
  .flag-list { display: flex; flex-wrap: wrap; gap: 0.25rem; margin: 0; padding: 0; list-style: none; }
  .flag-list li { padding: 0.125rem 0.375rem; border: var(--border-width) solid var(--border); font-size: var(--data-label-size); overflow-wrap: anywhere; }
  .properties { max-width: var(--measure); margin: 0; }
  .properties :is(dt, dd) { padding-block: 0.375rem; }
  .properties dd { font-variant-numeric: tabular-nums; }
  .mechanics .metadata-details, .properties-scope { margin: 0; padding: var(--data-padding); border-block-start: var(--border-width) solid var(--border); }
  .metadata-details > summary { color: var(--page-text); font-size: 1rem; }
  .metadata-details .properties { color: var(--page-text); }
  .metadata-raw { max-width: var(--measure); }
  .raw-content > p { margin-block: 0 0.5rem; }
</style>
