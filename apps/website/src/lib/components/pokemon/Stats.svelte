<script lang="ts">
  import type {
    LocalizedText,
    ResolvedPokemon,
  } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { RANGE_LEVELS, statRanges, type MechanicsGame, type StatBounds } from "#lib/data/stat-formulas.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { reasonText, t } from "#lib/i18n/pokemon.ts";
  import { t as calc } from "#lib/i18n/stat-calc.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    stats,
    game,
    mechanicsGame,
  }: {
    lang: Language;
    stats: ResolvedPokemon["stats"];
    game: string;
    mechanicsGame: MechanicsGame;
  } = $props();

  // Stat 9 is the single Generation I "Special"; render exactly the resolver's layout.
  const SPECIAL_STAT_ID = 9;

  // The page supplies the exact game used to resolve these historical base stats.
  const ranges = $derived(
    stats.status === "available" ? statRanges(mechanicsGame, stats.value) : null,
  );
  const hasUnitHp = $derived(
    stats.status === "available" && stats.value.some((stat) => stat.id === 1 && stat.value === 1),
  );
  const integer = $derived(new Intl.NumberFormat(lang));
  const bounds = (value: StatBounds) =>
    value.min === value.max
      ? integer.format(value.min)
      : calc(lang, "range", { min: integer.format(value.min), max: integer.format(value.max) });
</script>

{#snippet statName(stat: { id: number; name: LocalizedText })}
  {#if stat.id === SPECIAL_STAT_ID && stat.name.sourceLanguageId === null}
    <!-- PokéAPI has no localized name for Generation I Special; this is our UI label. -->
    {t(lang, "stat.special")}
  {:else}
    <Localized text={stat.name} />
  {/if}
{/snippet}

<section aria-labelledby="stats-heading">
  <h2 id="stats-heading">{t(lang, "stats.heading")}</h2>
  {#if stats.status === "available"}
    {#if stats.value.some((stat) => stat.id === SPECIAL_STAT_ID)}
      <p class="note">{t(lang, "stats.special")}</p>
    {/if}
    <div class="table-scroll" role="region" aria-labelledby="stats-heading" use:scrollable>
    <table>
      <caption>{t(lang, "stats.caption", { game })}</caption>
      <thead>
        <tr>
          <th scope="col">{t(lang, "stats.stat")}</th>
          <th scope="col" class="base">{t(lang, "stats.base")}</th>
          <th scope="col" class="numeric">{t(lang, "stats.effort")}</th>
        </tr>
      </thead>
      <tbody>
        {#each stats.value as stat (stat.id)}
          <tr data-stat={stat.id}>
            <th scope="row">{@render statName(stat)}</th>
            <td class="base">
              <div class="stat-measure">
                <span class="value">{integer.format(stat.value)}</span>
                <span
                  class="stat-matrix"
                  data-band={stat.value < 60 ? "red" : stat.value < 85 ? "orange" : stat.value < 110 ? "gold" : stat.value < 140 ? "green" : "blue"}
                  style:--stat-fill={`${stat.value / 255 * 100}%`}
                  aria-hidden="true"
                ></span>
              </div>
            </td>
            <td class="numeric">{stat.effort}</td>
          </tr>
        {/each}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t(lang, "stats.total")}</th>
          <td class="base"><span class="value">{integer.format(stats.value.reduce((sum, stat) => sum + stat.value, 0))}</span></td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    </div>
    {#if ranges}
      <details>
        <summary>{calc(lang, "rangesHeading")}</summary>
    {#if ranges?.status === "computed"}
      <div class="calculated-ranges">
      <h3 class="visually-hidden" id="stat-ranges-heading">{calc(lang, "rangesHeading")}</h3>
      <div class="table-scroll" role="region" aria-labelledby="stat-ranges-heading" use:scrollable>
      <table class="ranges">
        <caption>{calc(lang, "rangesCaption", { game })}</caption>
        <thead>
          <tr>
            <th scope="col">{t(lang, "stats.stat")}</th>
            {#each RANGE_LEVELS as level (level)}
              <th scope="col" class="numeric">{calc(lang, "level", { level })}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each stats.value as stat, index (stat.id)}
            {@const row = ranges.rows[index]!}
            <tr>
              <th scope="row">{@render statName(stat)}</th>
              {#each RANGE_LEVELS as level (level)}
                <td class="numeric">{bounds(row.levels[level])}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
      </div>
      <p class="note">{calc(lang, ranges.formula === "classic" ? "rangesClassic" : "rangesModern")}</p>
      <p class="note">{calc(lang, "rangesIndependent")}</p>
      {#if ranges.formula === "modern" && hasUnitHp}
        <p class="note">{calc(lang, "rangesShedinja")}</p>
      {/if}
      </div>
    {:else if ranges?.status === "not-computed"}
      <p class="note">
        {calc(
          lang,
          ranges.reason === "go-power"
            ? "rangesGoPower"
            : ranges.reason === "effort-levels"
              ? "rangesEffortLevels"
              : "rangesSpecialGame",
          { game },
        )}
      </p>
    {/if}
      </details>
    {/if}
  {:else}
    <p>{reasonText(lang, stats.reason)}</p>
  {/if}
</section>

<style>
  h2 { margin: 0 0 0.5rem; font-size: 1.125rem; }
  table { width: 100%; font-size: 0.875rem; }
  th, td { padding-inline-end: 0.5rem; }
  .stat-measure { display: flex; align-items: center; gap: 0.25rem; }
  .value { font-variant-numeric: tabular-nums; }
  .stat-measure .value { min-inline-size: 3.25ch; }
  .stat-matrix {
    /* 2px pixels with 1px gaps, with fewer columns on narrow screens. */
    --matrix-width: 72px;
    display: inline-grid;
    place-items: center;
    width: calc(var(--matrix-width) + 2 * (var(--border-width) + 2px));
    flex: none;
    padding: 2px;
    border: var(--border-width) solid var(--border-strong);
  }
  .stat-matrix[data-band="red"] { --matrix-fill: light-dark(#aa3434, #f47c78); }
  .stat-matrix[data-band="orange"] { --matrix-fill: light-dark(#994d1d, #ffa56b); }
  .stat-matrix[data-band="gold"] { --matrix-fill: light-dark(#7d610e, #edce66); }
  .stat-matrix[data-band="green"] { --matrix-fill: light-dark(#276b43, #81d399); }
  .stat-matrix[data-band="blue"] { --matrix-fill: light-dark(#365b93, #8cb9ff); }
  .stat-matrix::before {
    content: "";
    width: var(--matrix-width);
    height: 5px;
    background: linear-gradient(to right, var(--matrix-fill) var(--stat-fill), var(--border) 0);
    mask:
      linear-gradient(to right, #000 2px, transparent 0) 0 0 / 3px 100%,
      linear-gradient(to bottom, #000 2px, transparent 0) 0 0 / 100% 3px;
    mask-composite: intersect;
  }
  @media (max-width: 42rem) {
    .stat-matrix { --matrix-width: 60px; }
  }
  @media (forced-colors: active) {
    .stat-matrix::before {
      forced-color-adjust: none;
      --matrix-fill: CanvasText;
      background: linear-gradient(to right, var(--matrix-fill) var(--stat-fill), GrayText 0);
    }
  }
  details { margin-top: 0.75rem; font-size: 0.875rem; }
</style>

