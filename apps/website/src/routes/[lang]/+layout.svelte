<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import GameSelector, { setRegisterGameAvailability, setSelectedVersion } from "#lib/components/GameSelector.svelte";
  import type { ReadGameAvailability } from "#lib/components/GameSelector.svelte";
  import SearchDialog from "#lib/components/SearchDialog.svelte";
  import SectionSidebar from "#lib/components/SectionSidebar.svelte";
  import { readPreference, resolveContext, writePreference } from "#lib/data/context.ts";
  import { getGames } from "#lib/data/loader.ts";
  import { t } from "#lib/i18n/messages.ts";
  import { SITE_ORIGIN } from "#lib/site.ts";
  import type { LayoutProps } from "./$types";

  let { data, children }: LayoutProps = $props();

  let games = $state<GameOption[] | null>(null);
  let gamesFailed = $state(false);
  let savedVersion = $state<string | null>(null);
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

  const currentUrl = $derived(page.shallow?.url ?? page.url);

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

<div class="site-strip" bind:offsetHeight={stripHeight}>
  <GameSelector lang={data.lang} {games} value={version} onchange={selectVersion} error={gamesFailed}
    {isPokemonDetail} availability={isPokemonDetail ? readGameAvailability?.() : null} />
</div>
<SectionSidebar lang={data.lang} pathname={currentUrl.pathname} {version} />

<SearchDialog lang={data.lang} {games} {version} />

<noscript>
  <p class="noscript-notice">{t(data.lang, "noscript.notice")}</p>
</noscript>

<main id="main" class={{ "reference-page": !isPokemonDetail }} tabindex="-1">
  {@render children()}
</main>

<style>
  main {
    /* Keep content clear of the collapsed sidebar tab on narrow screens. */
    padding-inline-start: clamp(2rem, 3.5vw, 3rem);
  }
</style>
