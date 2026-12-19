<script lang="ts">
  import { Tabs } from "bits-ui";
  import type { Version, VersionGroup } from "../../../../../../packages/pokemon-data/src/types.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t, versionGroupName, versionName } from "#lib/i18n/pokemon.ts";

  let { lang, name, sprites, versions, versionGroups }: {
    lang: Language;
    name: string;
    sprites: unknown;
    versions: readonly Version[];
    versionGroups: readonly VersionGroup[];
  } = $props();

  function object(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  const VIEWS = [
    "front_default", "back_default", "front_shiny", "back_shiny",
    "front_female", "back_female", "front_shiny_female", "back_shiny_female",
    "front_gray", "back_gray", "front_gbc", "back_gbc",
    "front_transparent", "back_transparent", "front_transparent_gray", "back_transparent_gray",
    "front_shiny_transparent", "back_shiny_transparent",
  ] as const;
  type Image = { view: typeof VIEWS[number]; url: string };
  type Source = { id: string; label: string; images: Image[]; generation?: string };
  type Group = { id: "pixel" | "animated" | "home" | "games" | "artwork" | "icons"; sources: Source[] };

  function images(value: unknown): Image[] {
    const data = object(value);
    return VIEWS.flatMap((view) => {
      const url = data[view];
      return typeof url === "string" && url.length > 0 ? [{ view, url }] : [];
    });
  }

  function gameLabel(identifier: string): string {
    const version = versions.find((entry) => entry.identifier === identifier);
    if (version) return versionName(lang, version);
    const group = versionGroups.find((entry) => entry.identifier === (identifier === "omegaruby-alphasapphire" ? "omega-ruby-alpha-sapphire" : identifier));
    return (group && versionGroupName(lang, versions, group.id)) || identifier;
  }

  const groups = $derived.by(() => {
    const root = object(sprites);
    const other = object(root.other);
    const historical: Source[] = [];
    const icons: Source[] = [];
    // Source JSON keys are not chronological (generation-ix can precede generation-v).
    const generationOrder = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"];
    for (const [index, roman] of generationOrder.entries()) {
      const generation = t(lang, "identity.generation", { number: index + 1 });
      const games = object(object(root.versions)[`generation-${roman}`]);
      for (const [game, value] of Object.entries(games)) {
        const data = object(value);
        if (game === "icons") {
          icons.push({ id: roman, label: generation, images: images(data) });
          const animated = images(data.animated);
          if (animated.length) icons.push({ id: `${roman}-animated`, label: `${generation} · ${t(lang, "sprites.animated")}`, images: animated });
          continue;
        }
        const label = gameLabel(game);
        historical.push({ id: `${roman}-${game}`, label, generation, images: images(data) });
        const animated = images(data.animated);
        if (animated.length) historical.push({ id: `${roman}-${game}-animated`, label: `${label} · ${t(lang, "sprites.animated")}`, generation, images: animated });
        icons.push({ id: `${roman}-${game}`, label: `${generation} · ${label}`, images: images(data.icons) });
      }
    }
    const result: Group[] = [
      { id: "pixel", sources: [{ id: "pixel", label: "", images: images(root) }] },
      { id: "animated", sources: [{ id: "animated", label: "", images: images(other.showdown) }] },
      { id: "home", sources: [{ id: "home", label: "", images: images(other.home) }] },
      { id: "games", sources: historical },
      { id: "artwork", sources: [
        { id: "official", label: t(lang, "sprites.official"), images: images(other["official-artwork"]) },
        { id: "dream", label: t(lang, "sprites.dream"), images: images(other.dream_world) },
      ] },
      { id: "icons", sources: icons },
    ];
    return result.map((group) => ({ ...group, sources: group.sources.filter((source) => source.images.length > 0) }))
      .filter((group) => group.sources.length > 0);
  });

  let selectedTab = $state("pixel");
  let selections = $state<Record<string, string>>({});
  const activeTab = $derived(groups.some((group) => group.id === selectedTab) ? selectedTab : (groups[0]?.id ?? "pixel"));
  const activeGroup = $derived(groups.find((group) => group.id === activeTab));
  const activeSource = $derived(activeGroup?.sources.find((source) => source.id === selections[activeTab]) ?? activeGroup?.sources[0]);
  let failedUrls = $state<string[]>([]);
</script>

<section aria-labelledby="sprites-heading" class="sprite-gallery">
  <h2 id="sprites-heading">{t(lang, "sprites.heading")}</h2>
  {#if groups.length === 0}
    <p class="gallery-empty">{t(lang, "sprites.missing")}</p>
  {:else}
    <Tabs.Root value={activeTab} onValueChange={(value) => (selectedTab = value)}>
      <Tabs.List class="sprite-tabs" aria-label={t(lang, "sprites.heading")}>
        {#each groups as group (group.id)}
          <Tabs.Trigger class="sprite-tab" value={group.id}>{t(lang, `sprites.${group.id}`)}</Tabs.Trigger>
        {/each}
      </Tabs.List>
      {#each groups as group (group.id)}
        <Tabs.Content value={group.id}>
          {#if activeTab === group.id && activeSource}
            {#if activeSource.label}
              <div class="gallery-toolbar">
                {#if group.sources.length > 1}
                  <label class="source-picker">
                    <span>{t(lang, group.id === "games" ? "sprites.game" : "sprites.source")}</span>
                    <select value={activeSource.id} onchange={(event) => (selections[group.id] = event.currentTarget.value)}>
                      {#if group.id === "games"}
                        {#each [...new Set(group.sources.map((source) => source.generation))] as generation}
                          <optgroup label={generation}>
                            {#each group.sources.filter((source) => source.generation === generation) as source (source.id)}
                              <option value={source.id}>{source.label}</option>
                            {/each}
                          </optgroup>
                        {/each}
                      {:else}
                        {#each group.sources as source (source.id)}
                          <option value={source.id}>{source.label}</option>
                        {/each}
                      {/if}
                    </select>
                  </label>
                {:else}
                  <strong>{activeSource.label}</strong>
                {/if}
                {#if group.id === "games"}<p class="source-note">{t(lang, "sprites.note")}</p>{/if}
              </div>
            {/if}
            <div class={["sprite-grid", { "menu-icons": group.id === "icons", "large-art": group.id === "artwork" || group.id === "home" }]}>
              {#each activeSource.images as image (`${activeSource.id}-${image.view}-${image.url}`)}
                <figure>
                  <div class="sprite-frame">
                    {#if failedUrls.includes(image.url)}
                      <p class="sprite-missing" role="status">{t(lang, "sprites.loadError")}</p>
                    {:else}
                      <img
                        src={image.url}
                        alt={t(lang, "sprites.alt", { name, view: `${activeSource.label || t(lang, `sprites.${group.id}`)}, ${t(lang, `sprites.${image.view}`)}` })}
                        width={group.id === "icons" ? 64 : 192}
                        height={group.id === "icons" ? 64 : 192}
                        loading="lazy"
                        class={{ pixelated: group.id === "pixel" || group.id === "animated" || group.id === "icons" || group.id === "games" }}
                        onerror={() => (failedUrls = [...failedUrls, image.url])}
                      />
                    {/if}
                  </div>
                  <figcaption>{t(lang, `sprites.${image.view}`)}</figcaption>
                </figure>
              {/each}
            </div>
          {/if}
        </Tabs.Content>
      {/each}
    </Tabs.Root>
  {/if}
</section>

<style>
  .sprite-gallery {
    container: sprites / inline-size;
    border: var(--border-width) solid var(--border-strong);
  }
  h2 {
    margin: 0;
    padding: var(--data-padding);
    background: var(--surface-muted);
    font: 1.25rem / 1.25 var(--font-display);
  }
  .gallery-empty { margin: 0; padding: var(--data-padding); }
  .sprite-gallery :global(.sprite-tabs) {
    gap: 0.25rem;
    margin: 0;
    padding: 0.5rem 0.625rem;
    border-block: var(--border-width) solid var(--border);
  }
  .sprite-gallery :global(.sprite-tab) {
    min-width: 0;
    padding: 0.375rem 0.625rem;
    overflow-wrap: anywhere;
    font: 1rem / 1.2 var(--font-display);
    cursor: pointer;
  }
  .sprite-gallery :global(.sprite-tab:hover) { background: var(--accent-soft); }
  .sprite-gallery :global(.sprite-tab[data-state="active"]) {
    box-shadow: none;
    font-weight: 400;
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  .gallery-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.875rem;
    padding: var(--data-padding);
    border-block-end: var(--border-width) solid var(--border);
    font-size: var(--data-label-size);
  }
  .source-picker {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.375rem 0.5rem;
    min-width: 0;
    color: var(--muted);
  }
  .source-picker select {
    min-height: 2.75rem;
    max-width: 100%;
    padding-inline: 0.5rem;
    border: var(--border-width) solid var(--border-strong);
    border-radius: 0;
    background: var(--surface);
    color: var(--page-text);
    font: inherit;
  }
  .source-note { margin: 0; color: var(--muted); }
  .sprite-grid {
    --tile-width: 11.5rem;
    --frame-height: 9.5rem;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--tile-width)), 1fr));
    gap: 0.5rem;
    padding: 0.625rem;
  }
  .sprite-grid.large-art { --tile-width: 17.5rem; --frame-height: 13rem; }
  .sprite-grid.menu-icons { --tile-width: 7.5rem; --frame-height: 4.75rem; }
  figure {
    display: grid;
    grid-template-rows: auto 1fr;
    min-width: 0;
    margin: 0;
    border: var(--border-width) solid var(--border);
  }
  .sprite-frame {
    --checker: color-mix(in srgb, var(--surface), var(--page-text) 6%);
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    block-size: var(--frame-height);
    padding: 0.375rem;
    background: conic-gradient(var(--checker) 25%, var(--surface) 0 50%, var(--checker) 0 75%, var(--surface) 0) 0 0 / 16px 16px;
  }
  .sprite-frame img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
  .pixelated { image-rendering: pixelated; }
  figcaption {
    display: grid;
    place-items: center;
    min-height: 2rem;
    padding: 0.25rem 0.375rem;
    border-block-start: var(--border-width) solid var(--border);
    background: var(--surface-muted);
    overflow-wrap: anywhere;
    text-align: center;
    font: 0.9375rem / 1.2 var(--font-display);
  }
  .sprite-missing {
    margin: 0;
    color: var(--muted);
    text-align: center;
    font-size: var(--data-label-size);
  }
  @container sprites (max-width: 36rem) {
    .sprite-gallery :global(.sprite-tabs) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .sprite-grid:not(.large-art, .menu-icons) {
      --frame-height: 8rem;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .sprite-grid.large-art { --tile-width: 13rem; --frame-height: 11rem; }
  }
</style>
