<script lang="ts">
  import { onMount } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import GameSelector, { setRegisterGameAvailability, setSelectedVersion } from "#lib/components/GameSelector.svelte";
  import type { ReadGameAvailability } from "#lib/components/GameSelector.svelte";
  import SearchDialog from "#lib/components/SearchDialog.svelte";
  import { readPreference, resolveContext, writePreference } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { t } from "#lib/i18n/messages.ts";
  import { t as navigation } from "#lib/i18n/navigation.ts";
  import { SITE_ORIGIN } from "#lib/site.ts";
  import type { LayoutProps } from "./$types";

  let { data, children }: LayoutProps = $props();

  let games = $state<GameOption[] | null>(null);
  let gamesFailed = $state(false);
  let savedVersion = $state<string | null>(null);
  let browseOpen = $state(false);
  let moreOpen = $state(false);
  let stripHeight = $state(0);

  $effect(() => {
    document.documentElement.lang = data.lang;
    writePreference("language", data.lang);
  });

  $effect(() => {
    if (!stripHeight) return;
    const root = document.documentElement;
    root.style.setProperty("--site-strip-height", `${stripHeight}px`);
    return () => root.style.removeProperty("--site-strip-height");
  });

  afterNavigate(() => {
    browseOpen = false;
    moreOpen = false;
  });

  function dismissHeader(event: PointerEvent) {
    if (event.target instanceof Element && event.target.closest(".header-disclosure, [data-select-content]")) return;
    browseOpen = false;
    moreOpen = false;
  }

  function escapeHeader(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // A select menu handles Escape before the navigation disclosures.
    if (event.target instanceof Element && event.target.closest("[data-select-content]")) return;
    const summary = document.querySelector<HTMLElement>(".header-disclosure[open] > summary");
    if (!summary) return;
    browseOpen = false;
    moreOpen = false;
    summary.focus();
  }
  const currentUrl = $derived(page.shallow?.url ?? page.url);
  // `detail` is the per-entry route under each section, so detail pages mark their section.
  const sections = [
    { key: "pokemon", path: "", detail: "pokemon/" },
    { key: "moves", path: "move/", detail: "move/" },
    { key: "abilities", path: "ability/", detail: "ability/" },
    { key: "items", path: "item/", detail: "item/" },
    { key: "eggGroups", path: "egg-group/", detail: "egg-group/" },
    { key: "types", path: "types/", detail: "types/" },
    { key: "compare", path: "compare/", detail: "compare/" },
    { key: "moveset", path: "moveset/", detail: "moveset/" },
    { key: "locations", path: "location/", detail: "location/" },
  ] as const;
  const primarySections = sections.slice(0, 4);
  const secondarySections = sections.slice(4);
  const secondaryCurrent = $derived(secondarySections.some((section) => current(section)));

  function current(section: (typeof sections)[number]) {
    const pathname = currentUrl.pathname;
    if (pathname === `/${data.lang}/${section.path}`) return "page";
    return pathname.startsWith(`/${data.lang}/${section.detail}`) ? "true" : undefined;
  }

  // Games and the saved preference exist only in the browser, so prerendered HTML and the
  // first client render show a disabled selector rather than a guessed default game.
  onMount(() => {
    savedVersion = readPreference("version");
    getGames().then(
      (loaded) => {
        games = loaded;
      },
      () => {
        gamesFailed = true;
      },
    );
  });

  const version = $derived(
    games
      ? resolveContext({ url: currentUrl, language: data.lang, games, savedVersion }).version
      : null,
  );

  setSelectedVersion(() => version);

  let readGameAvailability = $state.raw<ReadGameAvailability | null>(null);
  setRegisterGameAvailability((read) => { readGameAvailability = read; });
  const isPokemonDetail = $derived(page.route.id === "/[lang]/pokemon/[id]");

  // Pages whose content depends on the game keep explicit game choices shareable.
  const versionedRoutes: ReadonlySet<string> = new Set([
    "/[lang]",
    "/[lang]/egg-group",
    "/[lang]/egg-group/[id]",
    "/[lang]/types",
    "/[lang]/types/coverage",
    "/[lang]/compare",
    "/[lang]/moveset",
    "/[lang]/location",
    "/[lang]/location/[id]",
  ]);

  function selectVersion(next: string) {
    writePreference("version", next);
    savedVersion = next;
    // Start from the shallow URL so catalogue filters and selected types survive game changes.
    const routeId = page.route.id ?? "";
    if (
      routeId.startsWith("/[lang]/pokemon/") ||
      versionedRoutes.has(routeId) ||
      currentUrl.searchParams.has("version")
    ) {
      const url = new URL(currentUrl.href);
      url.searchParams.set("version", next);
      void goto(url, { reset: false });
    }
  }

</script>

<svelte:head>
  <link rel="canonical" href={`${SITE_ORIGIN}${page.url.pathname}`} />
</svelte:head>

<a class="skip-link" href="#main">{t(data.lang, "site.skipToContent")}</a>

<svelte:window onpointerdown={dismissHeader} onkeydown={escapeHeader} />

{#snippet sectionLink(section: (typeof sections)[number])}
  <a
    href={resolve(`${data.lang}/${section.path}${version ? `?version=${encodeURIComponent(version)}` : ""}` as PathnameWithSearchOrHash)}
    aria-current={current(section)}
    onclick={() => { browseOpen = false; moreOpen = false; }}
  >{navigation(data.lang, section.key)}</a>
{/snippet}

{#snippet browseLinks(items: readonly (typeof sections)[number][])}
  <ul class="inline-list">
    {#each items as section (section.key)}
      <li>{@render sectionLink(section)}</li>
    {/each}
  </ul>
{/snippet}

<div class="site-strip" bind:offsetHeight={stripHeight}>
  <GameSelector lang={data.lang} {games} value={version} onchange={selectVersion} error={gamesFailed}
    {isPokemonDetail} availability={isPokemonDetail ? readGameAvailability?.() : null} />
</div>
<header class="site-header">
  <div class="site-bar">
    <nav class="primary-navigation desktop-navigation" aria-label={navigation(data.lang, "label")}>
      <ul class="inline-list">
        {#each primarySections as section (section.key)}
          <li>{@render sectionLink(section)}</li>
        {/each}
        <li>
          <details class="header-disclosure" name="header-panel" bind:open={moreOpen}>
            <summary aria-current={secondaryCurrent ? "true" : undefined}>
              {navigation(data.lang, "more")}
            </summary>
            <nav class="header-panel" aria-label={navigation(data.lang, "more")}>
              {@render browseLinks(secondarySections)}
            </nav>
          </details>
        </li>
      </ul>
    </nav>
    <details class="header-disclosure mobile-browse" name="header-panel" bind:open={browseOpen}>
      <summary>{navigation(data.lang, "browse")}</summary>
      <nav class="header-panel" aria-label={navigation(data.lang, "label")}>
        {@render browseLinks(sections)}
      </nav>
    </details>
  </div>
</header>

<SearchDialog lang={data.lang} {games} {version} />

<noscript>
  <p class="noscript-notice">{t(data.lang, "noscript.notice")}</p>
</noscript>

<main id="main" class:reference-page={!isPokemonDetail} tabindex="-1">
  {@render children()}
</main>
