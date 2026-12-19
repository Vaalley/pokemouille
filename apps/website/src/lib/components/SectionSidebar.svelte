<script lang="ts">
  import { afterNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { Language } from "../i18n/core.ts";
  import { t } from "../i18n/navigation.ts";

  let { lang, pathname, version }: { lang: Language; pathname: string; version: string | null } = $props();
  let rail: HTMLDivElement;
  let sidebar: HTMLDetailsElement;
  let toggle: HTMLElement;
  let mouseInside = false;
  let swipe: { id: number; x: number; y: number; opening: boolean } | undefined;

  // `detail` is the route prefix that keeps a section marked on subpages.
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

  const query = $derived(version ? `?version=${encodeURIComponent(version)}` : "");

  function current(section: (typeof sections)[number]) {
    if (pathname === `/${lang}/${section.path}`) return "page";
    return pathname.startsWith(`/${lang}/${section.detail}`) ? "true" : undefined;
  }

  afterNavigate(() => {
    sidebar.open = false;
  });

  function enter(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    mouseInside = true;
    sidebar.open = true;
  }

  function leave(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    mouseInside = false;
    // Don't hide a link that still has keyboard focus.
    if (!sidebar.contains(document.activeElement) || document.activeElement === toggle) sidebar.open = false;
  }

  function leaveFocus(event: FocusEvent) {
    if (!mouseInside && !sidebar.contains(event.relatedTarget as Node | null)) sidebar.open = false;
  }

  function dismiss(event: PointerEvent) {
    if (sidebar.open && !sidebar.contains(event.target as Node)) sidebar.open = false;
  }

  function escape(event: KeyboardEvent) {
    if (!sidebar.open || event.key !== "Escape" || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest("[data-select-content], [role='dialog']")) return;
    if (sidebar.contains(document.activeElement)) toggle.focus();
    sidebar.open = false;
  }

  function startSwipe(event: TouchEvent) {
    swipe = undefined;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    // Start in the left gutter, not in the page content or game bar.
    if (sidebar.open ? !sidebar.contains(touch.target as Node) : touch.clientX > 24 || touch.clientY < rail.getBoundingClientRect().top) return;
    swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY, opening: !sidebar.open };
  }

  function endSwipe(event: TouchEvent) {
    const start = swipe;
    swipe = undefined;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch || touch.identifier !== start.id) return;
    const dx = (touch.clientX - start.x) * (start.opening ? 1 : -1);
    const dy = Math.abs(touch.clientY - start.y);
    if (dx >= 48 && dx > 1.5 * dy) sidebar.open = start.opening;
  }
</script>

<svelte:window onpointerdown={dismiss} onkeydown={escape} ontouchstart={startSwipe} ontouchend={endSwipe} ontouchcancel={() => { swipe = undefined; }} />

<div class="sidebar-rail" bind:this={rail}>
  <details bind:this={sidebar} onpointerenter={enter} onpointerleave={leave} onfocusout={leaveFocus}>
    <summary class="custom-marker" bind:this={toggle} aria-label={t(lang, "browse")} aria-controls="section-navigation">
      <span class="browse-label">{t(lang, "browse")}</span>
      <span class="pixel-icon toggle-icon" data-icon="chevron-right" aria-hidden="true"></span>
    </summary>
    <nav id="section-navigation" aria-label={t(lang, "label")}>
      <ul>
        {#each sections as section, index (section.key)}
          <li class={{ "section-break": index === 4 }}>
            <a
              href={resolve(`${lang}/${section.path}${query}` as PathnameWithSearchOrHash)}
              aria-current={current(section)}
            >{t(lang, section.key)}</a>
          </li>
        {/each}
      </ul>
    </nav>
  </details>
</div>

<style>
  .sidebar-rail {
    --sidebar-top: var(--site-strip-height, 3rem);
    --tab-height: 2.75rem;
    position: fixed;
    z-index: 30;
    inset: var(--sidebar-top) auto 0 0;
    display: grid;
    align-items: center;
    width: min(16rem, calc(100vw - 2rem));
    pointer-events: none;
  }

  @media (any-hover: hover) and (any-pointer: fine) {
    /* The edge is hot along the viewport without catching clicks in the page. */
    details::before {
      position: absolute;
      inset: 0 auto 0 0;
      width: 0.5rem;
      pointer-events: auto;
      content: "";
    }
  }

  summary, nav {
    position: relative;
    pointer-events: auto;
    background: var(--surface);
    color: var(--page-text);
  }

  summary {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    min-height: var(--tab-height);
    border: var(--border-width) solid var(--border-strong);
    border-left: 0;
    cursor: pointer;
    list-style: none;
    font: 1rem / 1.25 var(--font-display);
    touch-action: pan-y pinch-zoom;
  }

  summary::-webkit-details-marker { display: none; }
  .browse-label { display: none; }

  details[open] summary {
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    padding-inline: 1rem;
    background: var(--surface-muted);
  }

  details[open] .browse-label { display: block; }
  details[open] .toggle-icon { rotate: 180deg; }

  nav {
    max-height: max(0px, calc(100dvh - var(--sidebar-top) - var(--tab-height)));
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y pinch-zoom;
    padding: 0.375rem;
    border: var(--border-width) solid var(--border-strong);
    border-top: 0;
    border-left: 0;
    box-shadow: var(--popover-shadow);
  }

  ul { margin: 0; padding: 0; list-style: none; }
  .section-break { margin-top: 0.375rem; padding-top: 0.375rem; border-top: var(--border-width) solid var(--border); }

  a:any-link {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    padding: 0.375rem 0.625rem;
    border: var(--border-width) solid transparent;
    color: var(--muted);
    font: 1rem / 1.25 var(--font-display);
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  a:any-link:is(:hover, :focus-visible, [aria-current]), summary:hover {
    background: var(--surface-muted);
    color: var(--page-text);
  }

  a[aria-current] { border-color: var(--accent); }
  :is(a, summary):focus-visible { outline-offset: -4px; }
</style>
