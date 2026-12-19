<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type {
    ResolvedPokemon,
    ReferenceData,
  } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { reasonText, t } from "#lib/i18n/pokemon.ts";
  import { normalizeSearchText } from "#lib/search/rank.ts";
  import Localized from "./Localized.svelte";
  import MoveIcon from "../MoveIcon.svelte";
  import { getMovePreviews } from "#lib/data/loader.ts";
  import DamageClassIcon from "../DamageClassIcon.svelte";
  import ResourceLinkPreview from "./ResourceLinkPreview.svelte";

  type Move = Extract<ResolvedPokemon["learnset"], { status: "available" }>["value"][number];
  type MoveMetadata = (typeof referenceMoves)[number];
  const sortKeys = ["move", "category", "power", "accuracy", "pp", "priority"] as const;
  type SortKey = (typeof sortKeys)[number];
  type Metric = Exclude<SortKey, "move">;
  type NumericMetric = Exclude<Metric, "category">;

  // Only level-up uses a recorded level of zero as a distinct source entry.
  const LEVEL_UP = 1;

  let {
    lang,
    learnset,
    games,
    versionGroupId,
    referenceMoves,
  }: {
    lang: Language;
    learnset: ResolvedPokemon["learnset"];
    /** Localized names of the selected version group's games. */
    games: string;
    versionGroupId: number;
    referenceMoves: ReadonlyArray<Pick<ReferenceData["moves"][number],
      "id" | "typeId" | "damageClassId" | "power" | "accuracy" | "pp" | "priority">>;
  } = $props();

  let query = $state("");
  let sortKey = $state<SortKey>("move");
  let ascending = $state(true);
  let expandedId = $state<number | null>(null);

  const collator = $derived(new Intl.Collator(lang));
  const number = $derived(new Intl.NumberFormat(lang));
  const moveMetadata = $derived(new Map(referenceMoves.map((move) => [move.id, move])));
  const versionQuery = $derived.by(() => {
    const version = page.url.searchParams.get("version");
    return version === null ? "" : `?version=${encodeURIComponent(version)}`;
  });

  function categoryName(category: number | undefined) {
    return category === 1 ? t(lang, "moves.status") :
      category === 2 ? t(lang, "moves.physical") :
      category === 3 ? t(lang, "moves.special") : undefined;
  }

  function numericValue(metric: NumericMetric, metadata: MoveMetadata | undefined) {
    const value = metadata?.[metric];
    return metric === "power" && value === 0 ? null : value;
  }

  function metricValue(metric: NumericMetric, metadata: MoveMetadata | undefined) {
    const value = numericValue(metric, metadata);
    if (value == null) return "—";
    if (metric === "accuracy") return `${value}%`;
    if (metric === "priority" && value > 0) return `+${value}`;
    return value;
  }

  function sourceLevel(source: Move) {
    return source.methodId === LEVEL_UP || source.level > 0 ? source.level : null;
  }

  const moves = $derived.by(() => {
    if (learnset.status !== "available") return [];
    const byMove = new Map<number, { name: Move["name"]; sources: Map<string, Move> }>();
    for (const source of learnset.value) {
      let move = byMove.get(source.moveId);
      if (!move) {
        move = { name: source.name, sources: new Map() };
        byMove.set(source.moveId, move);
      }
      move.sources.set(`${source.methodId}:${sourceLevel(source)}:${source.mastery}`, source);
    }
    return Array.from(byMove, ([id, { name, sources }]) => {
      const metadata = moveMetadata.get(id);
      return {
        id,
        name,
        matchName: normalizeSearchText(name.text),
        metadata,
        category: categoryName(metadata?.damageClassId),
        sources: [...sources.values()].sort((a, b) =>
          a.methodId - b.methodId || a.level - b.level || (a.mastery ?? -1) - (b.mastery ?? -1),
        ),
      };
    });
  });
  const metrics = $derived<Metric[]>(moves.some((move) => !!move.metadata?.priority)
    ? ["category", "power", "accuracy", "pp", "priority"]
    : ["category", "power", "accuracy", "pp"]);
  const activeSort = $derived(sortKey === "priority" && !metrics.includes("priority") ? "move" : sortKey);
  const sortedMoves = $derived.by(() => {
    const key = activeSort;
    const direction = ascending ? 1 : -1;
    function sortValue(move: (typeof moves)[number]) {
      if (key === "move") return move.name.text;
      if (key === "category") return move.category;
      return numericValue(key, move.metadata);
    }
    return moves.toSorted((a, b) => {
      const aValue = sortValue(a);
      const bValue = sortValue(b);
      // Unrecorded values stay last in both directions. Ties stay alphabetical.
      if (aValue == null && bValue != null) return 1;
      if (aValue != null && bValue == null) return -1;
      const difference = typeof aValue === "number" && typeof bValue === "number"
        ? aValue - bValue
        : typeof aValue === "string" && typeof bValue === "string"
          ? collator.compare(aValue, bValue)
          : 0;
      return direction * difference || collator.compare(a.name.text, b.name.text) || a.id - b.id;
    });
  });
  const search = $derived(normalizeSearchText(query));
  const visibleMoves = $derived(search ? sortedMoves.filter((move) => move.matchName.includes(search)) : sortedMoves);

  function sortBy(key: SortKey) {
    ascending = key === activeSort ? !ascending : key === "move" || key === "category";
    sortKey = key;
  }
</script>

{#snippet metricContent(metric: Metric, move: (typeof moves)[number], showLabel = false)}
  {#if metric === "category"}
    {#if move.category}
      <span class="damage-class" title={move.category}>
        <DamageClassIcon damageClassId={move.metadata?.damageClassId} />
        <span class={{ "visually-hidden": !showLabel }}>{move.category}</span>
      </span>
    {:else}
      —
    {/if}
  {:else}
    {metricValue(metric, move.metadata)}
  {/if}
{/snippet}

{#snippet sortHeader(key: SortKey)}
  {const current = $derived(activeSort === key)}
  <th
    scope="col"
    class={{
      metric: key !== "move",
      numeric: key !== "move" && key !== "category",
      category: key === "category",
      sorted: current && key !== "move",
    }}
    aria-sort={current ? (ascending ? "ascending" : "descending") : undefined}
  >
    <button class="sort-button" type="button" onclick={() => sortBy(key)}>
      {t(lang, `moves.${key}`)}
      <span class="sort-mark" aria-hidden="true">
        <span class="pixel-icon" data-icon={current ? (ascending ? "caret-up" : "caret-down") : "sort"} aria-hidden="true"></span>
      </span>
    </button>
  </th>
{/snippet}

<section aria-labelledby="moves-heading">
  <div class="toolbar">
    <h2 id="moves-heading">{t(lang, "moves.heading")} <span>· {games}</span></h2>
    {#if moves.length}
      <label class="search">
        <span class="visually-hidden">{t(lang, "moves.search")}</span>
        <span class="pixel-icon search-icon" data-icon="search" aria-hidden="true"></span>
        <input type="search" bind:value={query} placeholder={t(lang, "moves.search")} />
      </label>
    {/if}
  </div>
  {#if moves.length}
    <div class="mobile-sort">
      <label>
        {t(lang, "moves.sort")}
        <select bind:value={() => activeSort, sortBy}>
          <option value="move">{t(lang, "moves.move")}</option>
          {#each metrics as metric (metric)}
            <option value={metric}>{t(lang, `moves.${metric}`)}</option>
          {/each}
        </select>
      </label>
      <button
        type="button"
        aria-label={t(lang, ascending ? "moves.asc" : "moves.desc")}
        onclick={() => (ascending = !ascending)}
      >
        <span class="pixel-icon" data-icon={ascending ? "caret-up" : "caret-down"} aria-hidden="true"></span>
      </button>
    </div>
    <div class="learnset-scroll" role="region" aria-labelledby="moves-heading" {@attach scrollable}>
    <table aria-labelledby="moves-heading">
      <thead>
        <tr>
          {@render sortHeader("move")}
          <th scope="col" class="source-heading">{t(lang, "moves.sources")}</th>
          {#each metrics as metric (metric)}
            {@render sortHeader(metric)}
          {/each}
          <th scope="col" class="disclosure"><span class="visually-hidden">{t(lang, "moves.details")}</span></th>
        </tr>
      </thead>
      <tbody>
        {#each visibleMoves as move, index (move.id)}
          {const expanded = $derived(expandedId === move.id)}
          <tr class={["move-row", { striped: index % 2 === 1 }]}>
            <th scope="row">
              <ResourceLinkPreview href={`${resolve(`${lang}/move/${move.id}/`)}${versionQuery}`} class="move-link">
                <MoveIcon typeId={move.metadata?.typeId} /><Localized text={move.name} />
                {#snippet heading()}
                  <MoveIcon typeId={move.metadata?.typeId} />
                  <span><Localized text={move.name} /></span>
                {/snippet}
                {#snippet description()}
                  {#await getMovePreviews(lang, versionGroupId)}
                    {t(lang, "moves.loadingDescription")}
                  {:then previews}
                    {const description = $derived(previews[move.id])}
                    {#if description}
                      <Localized text={description} />
                    {:else}
                      {t(lang, "moves.noDescription")}
                    {/if}
                  {:catch}
                    {t(lang, "moves.descriptionError")}
                  {/await}
                {/snippet}
              </ResourceLinkPreview>
            </th>
            <td class="sources">
              <ul>
                {#each move.sources as source}
                  {const level = $derived(sourceLevel(source))}
                  <li class={{ "level-source": source.methodId === LEVEL_UP }}>
                    {#if level !== null && source.methodId === LEVEL_UP}
                      {t(lang, "moves.learnLevel", { level: number.format(level) })}
                    {:else}
                      <Localized text={source.method} />
                      {#if level !== null}<span> ({t(lang, "moves.learnLevel", { level: number.format(level) })})</span>{/if}
                    {/if}
                    {#if source.mastery !== null}
                      <span class="mastery">({t(lang, "moves.mastery", { level: number.format(source.mastery) })})</span>
                    {/if}
                  </li>
                {/each}
              </ul>
            </td>
            {#each metrics as metric (metric)}
              <td
                class={["metric", {
                  category: metric === "category",
                  numeric: metric !== "category",
                  sorted: activeSort === metric,
                }]}
              >
                {@render metricContent(metric, move)}
              </td>
            {/each}
            <td class="disclosure">
              <button
                type="button"
                aria-label={`${move.name.text}: ${t(lang, "moves.details")}`}
                aria-expanded={expanded}
                onclick={() => (expandedId = expanded ? null : move.id)}
              >
                <span class="pixel-icon row-chevron" data-icon="chevron-down" aria-hidden="true"></span>
              </button>
            </td>
          </tr>
          {#if expanded}
            <tr class="move-details">
              <td colspan="3">
                <dl>
                  {#each metrics as metric (metric)}
                    <div>
                      <dt>{t(lang, `moves.${metric}`)}</dt>
                      <dd>{@render metricContent(metric, move, true)}</dd>
                    </div>
                  {/each}
                </dl>
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </table>
    </div>
    {#if visibleMoves.length === 0}
      <p class="note" role="status">{t(lang, "moves.noMatches")}</p>
    {/if}
  {:else}
    <p class="note">
      {learnset.status === "available" ? t(lang, "moves.empty") : reasonText(lang, learnset.reason)}
    </p>
  {/if}
</section>

<style>
  section {
    border: var(--border-width) solid var(--border-strong);
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.5rem 0.625rem;
    border-block-end: var(--border-width) solid var(--border);
    background: var(--surface-muted);
  }
  h2 { margin: 0; font: 400 1.25rem / 1.25 var(--font-display); }
  h2 span { color: var(--muted); font-size: 0.875em; }
  .search { position: relative; flex: 0 1 14rem; min-inline-size: 0; }
  .search-icon {
    position: absolute;
    inset-inline-start: 0.5rem;
    inset-block-start: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    pointer-events: none;
  }
  input, select, .mobile-sort button {
    min-height: 2.25rem;
    border: var(--border-width) solid var(--border-strong);
    border-radius: 0;
    background: var(--page-background);
    color: var(--page-text);
    font: inherit;
  }
  input { width: 100%; padding-inline: 1.75rem 0.5rem; font-size: 0.875rem; }
  .note {
    max-inline-size: none;
    margin: 0;
    padding: 0.5rem 0.625rem;
    color: var(--muted);
    font-size: var(--data-label-size);
  }
  .learnset-scroll {
    /* Keep absolutely positioned screen-reader labels in the clipped scrollport. */
    position: relative;
    max-height: var(--learnset-max-height, min(48dvh, 22rem));
    overflow: auto;
    scroll-padding-block-start: 2.75rem;
  }
  .learnset-scroll:focus-visible { outline-offset: -2px; }
  table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.875rem; }
  th, td { padding: 0.125rem 0.625rem; vertical-align: middle; }
  thead th {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    padding-block: 0;
    background: var(--surface);
    color: var(--muted);
    font: 400 0.9375rem / 1.15 var(--font-display);
  }
  tbody > tr:last-child > :is(th, td) { border-block-end: 0; }
  .move-row.striped { background: color-mix(in srgb, var(--surface-muted), var(--surface)); }
  .category {
    text-align: center;
  }
  .sorted { background: color-mix(in srgb, var(--surface-muted) 50%, transparent); }
  thead .sorted { background: var(--surface-muted); }
  td.metric { color: var(--muted); }
  td.sorted { color: var(--page-text); font-weight: 600; }
  .metric { width: 1%; }
  td.metric { white-space: nowrap; }
  .sort-button {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2.125rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: inherit;
    white-space: nowrap;
  }
  .sort-mark {
    display: grid;
    place-items: center;
    inline-size: 1.125rem;
    block-size: 1.125rem;
    color: var(--muted);
  }
  th[aria-sort] .sort-button { color: var(--page-text); }
  th[aria-sort] .sort-mark { background: var(--page-text); color: var(--surface); }
  .sort-button:hover { color: var(--page-text); }
  .move-row :global(.move-link) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    vertical-align: middle;
  }
  .move-row th { width: 26%; }
  .source-heading { width: 24%; }
  .sources { color: var(--muted); font-size: var(--data-label-size); }
  .sources ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .sources li {
    padding: 0 0.3125rem;
    border: var(--border-width) solid var(--border);
    background: var(--surface);
    line-height: 1.35;
  }
  .sources .level-source { background: var(--surface-muted); color: var(--page-text); }
  .mastery { white-space: nowrap; }
  .damage-class { display: inline-flex; align-items: center; gap: 0.375rem; vertical-align: middle; }
  .move-row:focus-within { background: var(--accent-soft); }
  .mobile-sort, .disclosure, .move-details { display: none; }

  @media (hover: hover) {
    .move-row:hover { background: var(--accent-soft); }
  }

  @media (max-width: 46rem) {
    thead th { font-size: 0.875rem; }
    .search { flex: 1 1 100%; }
    .mobile-sort {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
      padding: 0.375rem 0.625rem;
      border-block-end: var(--border-width) solid var(--border);
      font-size: var(--data-label-size);
    }
    .mobile-sort select { padding-inline: 0.375rem; }
    .mobile-sort button { display: grid; place-items: center; width: 2.25rem; padding: 0; }
    .metric { display: none; }
    .source-heading { width: auto; }
    .move-row th { width: 54%; }
    .sources ul { gap: 0.1875rem; }
    .disclosure { display: table-cell; width: 1%; padding: 0 0.25rem 0 0; }
    .disclosure button {
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--page-text);
    }
    .disclosure button[aria-expanded="true"] .row-chevron { transform: rotate(180deg); }
    .move-details { display: table-row; }
    .move-details td { padding-block: 0.625rem; background: var(--surface-muted); }
    .move-details dl {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--border-width);
      border: var(--border-width) solid var(--border);
      background: var(--border);
      margin: 0;
    }
    .move-details dl > div {
      padding: 0.375rem 0.5rem;
      background: var(--surface);
    }
    .move-details dl > :first-child:nth-last-child(odd) { grid-column: 1 / -1; }
    .move-details dt { color: var(--muted); font-size: var(--data-label-size); }
    .move-details dd { margin: 0; font-variant-numeric: tabular-nums; }
  }
</style>
