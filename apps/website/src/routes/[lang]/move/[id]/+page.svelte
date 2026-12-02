<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import DamageClassIcon from "#lib/components/DamageClassIcon.svelte";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import RelatedPokemon from "#lib/components/RelatedPokemon.svelte";
  import MoveIcon from "#lib/components/MoveIcon.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import Machines from "#lib/components/Machines.svelte";
  import MoveProperties from "#lib/components/MoveProperties.svelte";
  import { t as catalogueText } from "#lib/i18n/catalogues.ts";
  import { t as machineText } from "#lib/i18n/machines.ts";
  import { t as relatedText } from "#lib/i18n/related.ts";
  import { t } from "#lib/i18n/move.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const lang = $derived(data.lang);
  const selectedVersion = getSelectedVersion();
  const catalogueHref = $derived.by(() => {
    const version = selectedVersion();
    return resolve(`${lang}/move/${version ? `?version=${encodeURIComponent(version)}` : ""}` as PathnameWithSearchOrHash);
  });
  const leadEffect = $derived(data.shortEffect ?? data.effect);
  const category = $derived(
    data.damageClassId === 1 ? t(lang, "status") :
    data.damageClassId === 2 ? t(lang, "physical") :
    data.damageClassId === 3 ? t(lang, "special") : t(lang, "missing"),
  );
</script>

<svelte:head>
  <title>{data.name.text} | {t(lang, "heading")} | Pokémouille</title>
  <meta name="description" content={`${data.name.text} (${t(lang, "heading")}). ${data.shortEffect?.text ?? t(lang, "scope")}`} />
</svelte:head>

<article class="entry">
  <header class="page-masthead entry-header">
    <a class="catalogue-link" href={catalogueHref}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M8 2 4 6l4 4" stroke="currentColor" stroke-width="1.5" />
      </svg>
      {catalogueText(lang, "move")}
    </a>
    <h1><MoveIcon typeId={data.typeId} /><span><Localized text={data.name} /></span></h1>
    <p class="page-meta">
      {t(lang, "number", { id: data.id })} <span aria-hidden="true">·</span>
      {t(lang, "generation", { generation: data.generationId })}
    </p>
  </header>

  <section class="page-panel move-overview" aria-labelledby="overview-heading">
    <div class="page-toolbar overview-header">
      <h2 id="overview-heading">{t(lang, "overview")}</h2>
      <dl class="move-tags">
        <div>
          <dt class="visually-hidden">{t(lang, "type")}</dt>
          <dd>{#if data.type}<TypeBadge typeId={data.typeId} name={data.type} />{:else}{t(lang, "missing")}{/if}</dd>
        </div>
        <div>
          <dt class="visually-hidden">{t(lang, "category")}</dt>
          <dd><DamageClassIcon damageClassId={data.damageClassId} /> {category}</dd>
        </div>
      </dl>
    </div>
    <dl class="move-metrics">
      <div><dt>{t(lang, "power")}</dt><dd>{@render metric(data.power || null)}</dd></div>
      <div><dt>{t(lang, "accuracy")}</dt><dd>{@render metric(data.accuracy, "%")}</dd></div>
      <div><dt>{t(lang, "pp")}</dt><dd>{@render metric(data.pp)}</dd></div>
      <div><dt>{t(lang, "priority")}</dt><dd>{data.priority}</dd></div>
      <div><dt>{t(lang, "effectChance")}</dt><dd>{@render metric(data.effectChance, "%")}</dd></div>
    </dl>
  </section>

  <section class="move-effect" aria-labelledby="effect-heading">
    <h2 id="effect-heading">{t(lang, "effect")}</h2>
    {#if leadEffect}
      <p class="effect-summary"><Localized text={leadEffect} /></p>
    {:else}
      <p class="detail-feedback detail-feedback--missing">{t(lang, "missing")}</p>
    {/if}
    {#if data.shortEffect && data.effect && data.shortEffect.text !== data.effect.text}
      <details class="page-disclosure">
        <summary>{t(lang, "fullEffect")}</summary>
        <p class="effect-text"><Localized text={data.effect} /></p>
      </details>
    {/if}
    <p class="page-meta">{t(lang, "scope")}</p>
  </section>

  <div class="page-toolbar jump-links">
    <a class="page-action" href="#related-pokemon">{relatedText(lang, "move.heading")}</a>
    {#if data.machines.mappings.length}
      <a class="page-action" href="#machine-mappings">{machineText(lang, "move.heading")}</a>
    {/if}
  </div>

  <MoveProperties {lang} move={data.move} stats={data.stats} />
  {#key data.id}
    <RelatedPokemon {lang} kind="move" data={data.related} />
  {/key}
  <Machines {lang} kind="move" data={data.machines} />

  <details class="page-disclosure descriptions">
    <summary id="descriptions-heading">{t(lang, "descriptions")} <small>({data.descriptions.length})</small></summary>
    {#if data.descriptions.length > 0}
      <div class="detail-table move-descriptions" role="region" aria-labelledby="descriptions-heading" use:scrollable>
        <table>
          <thead><tr><th scope="col">{t(lang, "games")}</th><th scope="col">{t(lang, "description")}</th></tr></thead>
          <tbody>
            {#each data.descriptions as row (row.id)}
              <tr><th scope="row">{row.games}</th><td><Localized text={row.text} /></td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="detail-feedback detail-feedback--empty">{t(lang, "noDescriptions")}</p>
    {/if}
  </details>
</article>

{#snippet metric(value: number | null, suffix = "")}
  {#if value === null}
    <span class="missing" aria-hidden="true" title={t(lang, "variable")}>—</span>
    <span class="visually-hidden">{t(lang, "variable")}</span>
  {:else}
    {value}{suffix}
  {/if}
{/snippet}

<style>
  .entry { display: grid; min-width: 0; gap: 1.25rem; }
  .entry .entry-header { margin: 0; }
  .entry-header h1 { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 0.5rem; }
  .catalogue-link { display: inline-flex; align-items: center; gap: 0.375rem; width: fit-content; min-height: 2rem; font-family: var(--font-display); }
  .move-overview { background: var(--surface); }
  .move-overview .overview-header {
    align-items: center;
    justify-content: space-between;
    padding: var(--data-padding);
    border-block-end: var(--border-width) solid var(--border);
    background: var(--surface-muted);
  }
  .overview-header h2, .move-effect h2 { margin: 0; font-size: 1.25rem; }
  .move-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin: 0; font-size: 0.875rem; }
  .move-tags dd { display: flex; align-items: center; gap: 0.375rem; margin: 0; }
  .move-metrics { display: flex; flex-wrap: wrap; gap: var(--border-width); margin: 0; background: var(--border); }
  .move-metrics > div { flex: 1 1 7rem; min-width: 0; padding: var(--data-padding); background: var(--surface); }
  .move-metrics dt { color: var(--muted); font-size: var(--data-label-size); }
  .move-metrics dd { margin: 0; font: 1.5rem / 1.25 var(--font-display); font-variant-numeric: tabular-nums; }
  .move-metrics .missing { color: var(--muted); }
  .effect-summary, .effect-text { margin-block: 0.5rem 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .effect-summary { font-weight: 600; }
  .effect-text { margin: 0; color: var(--page-text); font-size: 0.9375rem; }
  .move-effect .page-meta { margin-block: 0.625rem 0; }
  .jump-links { margin-block-start: -0.5rem; }
  .descriptions { border-block: var(--border-width) solid var(--border); }
  .descriptions summary { color: var(--page-text); font-size: 1.125rem; }
  .descriptions summary small { color: var(--muted); font-size: 0.875em; }
  .move-descriptions { margin-block: 0.5rem; }
  .move-descriptions thead th { font: 0.9375rem / 1.25 var(--font-display); }
  .move-descriptions th[scope="row"] { width: 30%; }
  .move-descriptions td { white-space: pre-line; overflow-wrap: anywhere; }
</style>
