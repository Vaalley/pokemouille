<script lang="ts">
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { getSelectedVersion } from "#lib/components/GameSelector.svelte";
  import ItemIcon from "#lib/components/ItemIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { DEFAULT_VERSION, readPreference } from "#lib/data/context.ts";
  import { t } from "#lib/i18n/breeding.ts";
  import type { PageProps } from "./$types";
  import { eggGroupCopy as copy } from "./copy.ts";

  let { data }: PageProps = $props();
  let saved = $state<string | null>(null);
  let mounted = $state(false);
  onMount(() => { saved = readPreference("version"); mounted = true; });
  const selectedVersion = getSelectedVersion();
  const version = $derived(selectedVersion() ?? (mounted
    ? (page.shallow?.url ?? page.url).searchParams.get("version") ?? saved ?? DEFAULT_VERSION
    : null));
  const groups = $derived.by(() => {
    const collator = new Intl.Collator(data.lang);
    return data.groups
      .map((group) => ({ id: group.id, name: localize(group.names, data.lang, group.identifier) }))
      .sort((a, b) => collator.compare(a.name.text, b.name.text));
  });
</script>
<svelte:head><title>{t(data.lang, "index")} — Pokémouille</title></svelte:head>
<header class="page-masthead">
  <h1 class="directory-title"><ItemIcon identifier="lucky-egg" /> <span>{t(data.lang, "index")}</span></h1>
  <p>{copy(data.lang, "intro")}</p>
</header>

{#if groups.length}
  <nav class="page-panel group-directory" aria-label={t(data.lang, "index")}>
    <p class="page-meta group-count">{copy(data.lang, "total", { count: groups.length })}</p>
    <ul class="group-list" role="list">
      {#each groups as group (group.id)}
        <li>
          <a href={resolve(`${data.lang}/egg-group/${group.id}/${version ? `?${new URLSearchParams({ version })}` : ""}` as PathnameWithSearchOrHash)}>
            <span><Localized text={group.name} /></span>
            <span class="arrow" aria-hidden="true">→</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{:else}
  <p class="page-panel empty-state">{copy(data.lang, "emptyGroups")}</p>
{/if}

<details class="page-disclosure">
  <summary>{t(data.lang, "sourceNotes")}</summary>
  <p>{t(data.lang, "current")}</p>
</details>

<style>
  .directory-title { display: flex; align-items: center; gap: 0.625rem; }
  .group-count { margin: 0; padding: var(--data-padding); background: var(--surface-muted); font-variant-numeric: tabular-nums; }
  .group-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); margin: 0; padding: 0; list-style: none; }
  .group-list li { min-width: 0; border-block-start: var(--border-width) solid var(--border); }
  .group-list a:any-link { display: flex; align-items: center; justify-content: space-between; gap: 0.625rem; min-height: 2.75rem; height: 100%; padding: var(--data-padding); color: var(--page-text); font: 1.125rem/1.3 var(--font-display); text-decoration: none; overflow-wrap: anywhere; }
  .group-list a:is(:hover, :focus-visible) { background: var(--accent-soft); }
  .group-list a:is(:hover, :focus-visible) > :first-child { text-decoration: underline; }
  .group-list :global(small) { font-family: var(--font-body); }
  .arrow { flex: 0 0 auto; color: var(--muted); }
  .empty-state { margin: 0; padding: var(--data-padding); }
  details { margin-block-start: 0.625rem; }
  details p { margin-block: 0.375rem 0; }
</style>
