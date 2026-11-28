<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { DEFAULT_VERSION, readPreference } from "#lib/data/context.ts";
  import { t } from "#lib/i18n/breeding.ts";
  import type { PageProps } from "./$types";
  let { data }: PageProps = $props();
  let saved = $state<string | null>(null);
  let mounted = $state(false);
  onMount(() => { saved = readPreference("version"); mounted = true; });
  const version = $derived(mounted ? (page.shallow?.url ?? page.url).searchParams.get("version") ?? saved ?? DEFAULT_VERSION : null);
</script>
<svelte:head><title>{t(data.lang, "index")} — Pokémouille</title></svelte:head>
<header class="page-header">
  <h1>{t(data.lang, "index")} <span class="group-count">{data.groups.length}</span></h1>
</header>
<aside class="source-notes" aria-label={t(data.lang, "sourceNotes")}>
  <p class="note">{t(data.lang, "current")}</p>
</aside>
<nav class="group-directory" aria-label={t(data.lang, "index")}>
  <ul>
    {#each data.groups as group (group.id)}
      <li>
        <a href={resolve(`${data.lang}/egg-group/${group.id}/${version ? `?${new URLSearchParams({ version })}` : ""}` as PathnameWithSearchOrHash)}>
          <span>{localize(group.names, data.lang, group.identifier).text}</span>
          <span class="arrow" aria-hidden="true">→</span>
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .page-header { padding-block-end: 1.25rem; border-block-end: var(--border-width) solid var(--border); }
  h1 { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.75rem; overflow-wrap: anywhere; }
  .group-count { color: var(--muted); font: 500 1rem/1.6 var(--font-body); font-variant-numeric: tabular-nums; }
  .source-notes { max-width: var(--measure); margin-block: 1rem 1.75rem; }
  .source-notes p { margin: 0; }
  .group-directory { min-width: 0; }
  ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); column-gap: 2rem; padding: 0; margin: 0; list-style: none; }
  li { min-width: 0; border-block-end: var(--border-width) solid var(--border); }
  a { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: 3.25rem; height: 100%; padding: 0.75rem 0.25rem; font-weight: 600; overflow-wrap: anywhere; }
  a:hover { background: var(--accent-soft); }
  a:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 3px; }
  .arrow { flex-shrink: 0; color: var(--muted); }
</style>
