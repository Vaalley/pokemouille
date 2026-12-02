<script lang="ts">
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../../packages/pokemon-data/src/localization.ts";
  import { introductionStatus } from "../../../../../../../packages/pokemon-data/src/resolve.ts";
  import ItemIcon from "#lib/components/ItemIcon.svelte";
  import PokemonIcon from "#lib/components/PokemonIcon.svelte";
  import Localized from "#lib/components/pokemon/Localized.svelte";
  import { genderPercent } from "#lib/data/breeding.ts";
  import { pokemonHref, readPreference, resolveContext } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { t } from "#lib/i18n/breeding.ts";
  import { normalizeSearchText } from "#lib/search/rank.ts";
  import type { PageProps } from "./$types";
  import { eggGroupCopy as copy } from "../copy.ts";

  let { data }: PageProps = $props();
  let games = $state<GameOption[] | null>(null);
  let failed = $state(false);
  let mounted = $state(false);
  let query = $state("");
  let searchInput = $state<HTMLInputElement>();

  afterNavigate(({ from, to }) => {
    if (from?.params?.id !== to?.params?.id || from?.params?.lang !== to?.params?.lang) query = "";
  });
  onMount(() => { mounted = true; getGames().then((loaded) => { games = loaded; }, () => { failed = true; }); });
  const context = $derived(games ? resolveContext({ url: page.shallow?.url ?? page.url, language: data.lang, games, savedVersion: readPreference("version") }) : null);
  const game = $derived(games?.find((entry) => entry.version.identifier === context?.version));
  const linkVersion = $derived(context?.version ?? (mounted ? (page.shallow?.url ?? page.url).searchParams.get("version") : null));
  const name = $derived(localize(data.group.names, data.lang, data.group.identifier));
  const groupNames = $derived(new Map(data.groups.map((group) =>
    [group.id, localize(group.names, data.lang, group.identifier)],
  )));
  const filter = $derived(normalizeSearchText(query));
  const searchNames = $derived(data.members.map((member) => ({
    member,
    name: normalizeSearchText(member.names[data.lang].text),
    english: data.lang === "en" ? "" : normalizeSearchText(member.names.en.text),
  })));
  const members = $derived.by(() => {
    if (!filter) return data.members;
    if (/^\d+$/.test(filter)) {
      const dexId = Number(filter);
      return data.members.filter((member) => member.speciesId === dexId);
    }
    const matches: typeof data.members = [];
    for (const { member, name, english } of searchNames) {
      if (name.includes(filter) || english.includes(filter)) matches.push(member);
    }
    return matches;
  });

  function eggGroupHref(id?: number) {
    const suffix = linkVersion ? `?${new URLSearchParams({ version: linkVersion })}` : "";
    return resolve(`${data.lang}/egg-group/${id === undefined ? "" : `${id}/`}${suffix}` as PathnameWithSearchOrHash);
  }

  function reset() {
    query = "";
    searchInput?.focus();
  }
</script>
<svelte:head><title>{name.text} — {t(data.lang, "index")} — Pokémouille</title></svelte:head>
<nav class="directory-link" aria-label={t(data.lang, "index")}>
  <a class="page-action" href={eggGroupHref()}><span aria-hidden="true">←</span> {t(data.lang, "index")}</a>
</nav>
<header class="page-masthead">
  <h1 class="group-title"><ItemIcon identifier="lucky-egg" /> <span><Localized text={name} /></span></h1>
  <p>{copy(data.lang, "memberIntro")}</p>
</header>
<section class="page-panel members" aria-labelledby="members-heading">
  <header class="members-header">
    <div class="member-heading">
      <h2 id="members-heading">{t(data.lang, "members")}</h2>
      <p class="page-meta member-count" role="status" aria-atomic="true">
        {filter
          ? copy(data.lang, "filtered", { count: members.length, total: data.members.length })
          : copy(data.lang, "total", { count: data.members.length })}
      </p>
    </div>
    {#if mounted && data.members.length}
      <div class="page-toolbar" role="search" aria-labelledby="members-heading">
        <div class="member-filter">
          <label class="page-meta" for="member-query">{copy(data.lang, "nameFilter")}</label>
          <input id="member-query" type="search" bind:this={searchInput} bind:value={query} />
        </div>
        <button class="page-action" type="button" disabled={!query} onclick={reset}>{copy(data.lang, "reset")}</button>
      </div>
    {/if}
    <noscript><p class="page-meta game-message">{copy(data.lang, "noScript")}</p></noscript>
    {#if failed}
      <p class="page-meta game-message" role="alert">{t(data.lang, "gameError")}</p>
    {:else if mounted && !game}
      <p class="page-meta game-message" role="status">{t(data.lang, "gamePending")}</p>
    {/if}
    <details class="page-disclosure">
      <summary>{t(data.lang, "sourceNotes")}</summary>
      <p>{t(data.lang, "current")}</p>
      <p>{t(data.lang, "chronology")}</p>
      <p>{t(data.lang, "formScope")}</p>
    </details>
  </header>
  {#if members.length}
    <ul class="member-list" role="list">
      {#each members as member (member.pokemonId)}
        {@const ratio = genderPercent(member.genderRate)}
        {@const status = game ? introductionStatus(member.generationId, member.introductionOrder, game.group) : null}
        {@const otherGroups = member.eggGroupIds.filter((groupId) => groupId !== data.group.id)}
        <li class="member-row">
          <a class="member-link" href={resolve(pokemonHref(data.lang, member.speciesId, { version: linkVersion, form: member.form }).slice(1) as PathnameWithSearchOrHash)}>
            <PokemonIcon speciesId={member.speciesId} />
            <span class="member-identity">
              <span class="member-name"><Localized text={member.names[data.lang]} /></span>
              <span class="page-meta member-number">#{member.speciesId}</span>
            </span>
          </a>
          <dl class="member-facts">
            <div>
              <dt class="page-meta">{t(data.lang, "gender")}</dt>
              <dd>{ratio ? t(data.lang, "ratio", ratio) : member.genderRate === -1 ? t(data.lang, "genderless") : t(data.lang, "unknown")}</dd>
            </div>
            <div>
              <dt class="page-meta">{t(data.lang, "other")}</dt>
              <dd>
                {#if otherGroups.length}
                  <ul class="other-groups" role="list">
                    {#each otherGroups as groupId (groupId)}
                      {@const otherGroup = groupNames.get(groupId)}
                      <li>{#if otherGroup}<a href={eggGroupHref(groupId)}><Localized text={otherGroup} /></a>{:else}{t(data.lang, "unknown")}{/if}</li>
                    {/each}
                  </ul>
                {:else}
                  <span class="page-meta">{t(data.lang, "noOtherGroups")}</span>
                {/if}
              </dd>
            </div>
            <div>
              <dt class="page-meta">{t(data.lang, "chronologyLabel")}</dt>
              <dd class:later={status === "not-introduced"}>{status ? t(data.lang, status === "available" ? "introduced" : status === "not-introduced" ? "later" : "undated") : "—"}</dd>
            </div>
          </dl>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="empty-state">{copy(data.lang, data.members.length ? "noMatches" : "noMembers")}</p>
  {/if}
</section>
<style>
  .directory-link { margin-block-end: 0.75rem; }
  .group-title { display: flex; align-items: center; gap: 0.625rem; }
  .members-header, .empty-state { padding: var(--data-padding); }
  .members-header { background: var(--surface-muted); }
  .member-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.25rem 0.875rem; }
  .member-heading h2 { margin: 0; font-size: 1.375rem; }
  .member-count { margin: 0; }
  .member-count, .member-number { font-variant-numeric: tabular-nums; }
  .page-toolbar { margin-block-start: 0.5rem; }
  .member-filter { display: grid; flex: 1 1 15rem; max-width: 32rem; min-width: 0; gap: 0.25rem; }
  .member-filter input { width: 100%; min-height: 2.5rem; padding: 0.375rem 0.625rem; }
  .game-message, details p { margin: 0.375rem 0; }
  .member-list, .other-groups { margin: 0; padding: 0; list-style: none; }
  .member-row, .empty-state { border-block-start: var(--border-width) solid var(--border); }
  .member-row {
    display: grid;
    grid-template-columns: minmax(12rem, 1fr) minmax(0, 3fr);
    gap: 0.5rem 1rem;
    align-items: center;
    padding: var(--data-padding);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .member-row:focus-within { background: var(--accent-soft); }
  .member-link { display: flex; align-items: center; gap: 0.375rem; width: fit-content; min-width: 0; max-width: 100%; min-height: 2.75rem; }
  .member-identity { display: grid; min-width: 0; }
  .member-name { font-weight: 600; }
  .member-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem 0.875rem; margin: 0; }
  dd { margin: 0.125rem 0 0; font-size: 0.875rem; }
  .other-groups { display: flex; flex-wrap: wrap; gap: 0 0.625rem; }
  .other-groups a { display: inline-block; padding-block-end: 0.375rem; }
  .later { color: var(--muted); }
  .empty-state { margin: 0; }
  @media (max-width: 51rem) {
    .member-row { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 36rem) {
    .member-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.375rem 0.75rem; }
    .member-facts > :last-child { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.25rem 0.5rem; }
    .member-facts > :last-child dd { margin-block-start: 0; }
  }
</style>
