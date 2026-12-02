<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import AbilityIcon from "#lib/components/AbilityIcon.svelte";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import RelatedPokemon from "#lib/components/RelatedPokemon.svelte";
  import { t } from "#lib/i18n/ability.ts";
  import { t as catalogueText } from "#lib/i18n/catalogues.ts";
  import { t as relatedText } from "#lib/i18n/related.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const lang = $derived(data.lang);
  const selectedVersion = getSelectedVersion();
  const catalogueHref = $derived.by(() => {
    const version = selectedVersion();
    return resolve(`${lang}/ability/${version ? `?version=${encodeURIComponent(version)}` : ""}` as PathnameWithSearchOrHash);
  });
  const leadEffect = $derived(data.shortEffect ?? data.effect);
</script>

<svelte:head>
  <title>{t(lang, "meta.title", { name: data.name.text })}</title>
  <meta name="description" content={t(lang, "meta.description", { name: data.name.text })} />
</svelte:head>

<article class="entry">
  <header class="page-masthead entry-header">
    <a class="catalogue-link" href={catalogueHref}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M8 2 4 6l4 4" stroke="currentColor" stroke-width="1.5" />
      </svg>
      {catalogueText(lang, "ability")}
    </a>
    <h1><AbilityIcon /><span><Localized text={data.name} /></span></h1>
    <p class="page-meta">
      {t(lang, "identity.number")} {data.abilityId} <span aria-hidden="true">·</span>
      {t(lang, "generation", { generation: data.generationId })}
    </p>
  </header>

  <section class="page-panel effect-panel" aria-labelledby="effects-heading">
    <h2 id="effects-heading">{t(lang, "effect.heading")}</h2>
    <div class="effect-body">
      {#if leadEffect}
        <p class="effect-lead source-text"><Localized text={leadEffect} /></p>
      {:else}
        <p class="page-meta">{t(lang, "effect.missing")}</p>
      {/if}
      {#if data.shortEffect && data.effect && data.shortEffect.text !== data.effect.text}
        <details class="page-disclosure">
          <summary>{t(lang, "effect.full")}</summary>
          <p class="source-text"><Localized text={data.effect} /></p>
        </details>
      {/if}
      <p class="page-meta">{t(lang, "effect.scope")}</p>
    </div>
  </section>

  <div class="page-toolbar jump-links">
    <a class="page-action" href="#related-pokemon">{relatedText(lang, "ability.heading")}</a>
  </div>
  {#key data.abilityId}
    <RelatedPokemon {lang} kind="ability" data={data.related} />
  {/key}

  <details class="page-disclosure reference-notes">
    <summary>{t(lang, "history.heading")} <small>({data.history.length})</small></summary>
    <p class="page-meta">{t(lang, "history.scope")}</p>
    {#if data.history.length}
      <ol class="history-list" role="list">
        {#each data.history as change (change.versionGroupId)}
          <li class="history-entry">
            <h3>
              <span class="history-before">{t(lang, "history.before")}</span>
              {#each change.games as game, index}
                {#if index > 0} / {/if}<Localized text={game} />
              {/each}
            </h3>
            <div class="history-texts">
              {#each change.texts as text}
                <p class="source-text">
                  {#if text}
                    <Localized {text} />
                  {:else}
                    <span class="detail-feedback detail-feedback--missing detail-feedback--inline">{t(lang, "history.missing")}</span>
                  {/if}
                </p>
              {/each}
            </div>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="detail-feedback detail-feedback--empty">{t(lang, "history.empty")}</p>
    {/if}
  </details>

  <details class="page-disclosure reference-notes">
    <summary id="descriptions-heading">{t(lang, "flavor.heading")} <small>({data.descriptions.length})</small></summary>
    <p class="page-meta" id="descriptions-scope">{t(lang, "flavor.scope")}</p>
    {#if data.descriptions.length}
      <div
        class="detail-table description-table"
        role="region"
        aria-labelledby="descriptions-heading"
        aria-describedby="descriptions-scope"
        use:scrollable
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{t(lang, "flavor.games")}</th>
              <th scope="col">{t(lang, "flavor.text")}</th>
            </tr>
          </thead>
          <tbody>
            {#each data.descriptions as description (description.versionGroupId)}
              <tr>
                <th scope="row">
                  {#each description.games as game, index}
                    {#if index > 0} / {/if}<Localized text={game} />
                  {/each}
                </th>
                <td class="source-text">
                  {#if description.text}
                    <Localized text={description.text} />
                  {:else}
                    <span class="detail-feedback detail-feedback--missing detail-feedback--inline">{t(lang, "flavor.missing")}</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="detail-feedback detail-feedback--empty">{t(lang, "flavor.empty")}</p>
    {/if}
  </details>
</article>

<style>
  .entry { display: grid; min-width: 0; gap: 1.25rem; }
  .entry .entry-header { margin: 0; }
  .entry-header h1 { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 0.5rem; }
  .catalogue-link { display: inline-flex; align-items: center; gap: 0.375rem; width: fit-content; min-height: 2rem; font-family: var(--font-display); }
  .effect-panel h2 { margin: 0; padding: var(--data-padding); border-block-end: var(--border-width) solid var(--border); background: var(--surface-muted); font-size: 1.25rem; }
  .effect-body { display: grid; gap: 0.375rem; padding: var(--data-padding); }
  .effect-body p { margin: 0; }
  .effect-lead { font-weight: 600; }
  .effect-body details p { color: var(--page-text); font-size: 0.9375rem; }
  .source-text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .jump-links { margin-block-start: -0.5rem; }
  .reference-notes { border-block-start: var(--border-width) solid var(--border); }
  .reference-notes > summary { color: var(--page-text); font-size: 1.125rem; }
  .reference-notes > summary small { color: var(--muted); font-size: 0.875em; }
  .reference-notes > p { margin-block: 0.5rem; }
  .history-list { display: grid; gap: 0; margin: 0.75rem 0 0; padding: 0; list-style: none; }
  .history-entry { padding: var(--data-padding); border-block-start: var(--border-width) solid var(--border); }
  .history-entry h3 { margin: 0; color: var(--page-text); font: 1rem / 1.25 var(--font-display); }
  .history-before { color: var(--muted); }
  .history-texts p { margin-block: 0.375rem 0; color: var(--page-text); font-size: 0.9375rem; }
  .description-table { margin-block: 0.5rem; color: var(--page-text); }
  .description-table thead th { font: 0.9375rem / 1.25 var(--font-display); }
  .description-table th[scope="row"] { width: 30%; }
</style>
