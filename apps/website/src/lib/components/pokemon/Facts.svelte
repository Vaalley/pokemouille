<script lang="ts">
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { captureChance, eggSteps, type MechanicsGame } from "#lib/data/stat-formulas.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as calc } from "#lib/i18n/stat-calc.ts";

  let {
    lang,
    speciesFacts,
    game,
    mechanicsGame,
  }: {
    lang: Language;
    speciesFacts: ResolvedPokemon["speciesFacts"];
    game: string;
    mechanicsGame: MechanicsGame;
  } = $props();

  const chance = $derived(
    new Intl.NumberFormat(lang, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  );
  const integer = $derived(new Intl.NumberFormat(lang));

  const capture = $derived(
    speciesFacts.status === "available"
      ? captureChance(mechanicsGame, speciesFacts.value.captureRate)
      : null,
  );
  const hatchCounter = $derived.by(() => {
    if (speciesFacts.status !== "available") return null;
    const value = speciesFacts.value.sourceFacts.hatch_counter;
    return typeof value === "number" ? value : null;
  });
  const hatch = $derived(eggSteps(mechanicsGame, hatchCounter));
</script>

{#if capture}
  <h3 class="raw-facts-heading">{calc(lang, "calcHeading", { game })}</h3>
  <dl class="raw-facts-list">
    <div>
      <dt>{calc(lang, "captureChance")}</dt>
      <dd>
        {#if capture.status === "not-computed"}
          {calc(lang, capture.reason === "different-system" ? "captureNotComputed" : "captureNotVerified")}
        {:else if capture.min !== capture.max}
          {calc(lang, "captureRange", { min: chance.format(capture.min), max: chance.format(capture.max) })}
        {:else}
          {calc(lang, capture.approximate ? "captureApproximate" : "captureValue", { percent: chance.format(capture.min) })}
        {/if}
      </dd>
    </div>
    <div>
      <dt>{calc(lang, hatch.status === "cycles-only" ? "eggCycles" : "eggSteps")}</dt>
      <dd>
        {#if hatch.status === "no-breeding"}
          {calc(lang, "eggNoBreeding")}
        {:else if hatch.status === "not-recorded"}
          {calc(lang, "eggNotRecorded")}
        {:else if hatch.status === "cycles-only"}
          {calc(lang, "eggCyclesOnly", { cycles: integer.format(hatch.cycles) })}
        {:else}
          {calc(lang, "eggStepsValue", {
            steps: integer.format(hatch.steps),
            cycles: integer.format(hatch.cycles),
            perCycle: integer.format(hatch.stepsPerCycle),
          })}
        {/if}
      </dd>
    </div>
  </dl>
  {#if capture.status === "computed" || hatch.status === "computed" || hatch.status === "cycles-only"}
    <details class="calculation-notes">
      <summary>{calc(lang, "methodology")}</summary>
      {#if capture.status === "computed" || hatch.status === "computed"}
        <p class="note">{calc(lang, "calcScope")}</p>
      {/if}
      {#if capture.status === "computed"}
        <p class="note">{calc(lang, "captureAssumptions")}</p>
        {#if capture.min !== capture.max}
          <p class="note">{calc(lang, "captureHpRange")}</p>
        {/if}
        {#if capture.approximate}
          <p class="note">{calc(lang, "captureRounding")}</p>
        {/if}
      {/if}
      {#if hatch.status === "computed"}
        <p class="note">{calc(lang, "eggStepsNote")}</p>
        {#each hatch.notes as note (note)}
          <p class="note">
            {calc(lang, note === "extra-cycle" ? "eggExtraCycle" : "eggSpecialDates")}
          </p>
        {/each}
      {:else if hatch.status === "cycles-only"}
        <p class="note">{calc(lang, "eggCyclesOnlyNote")}</p>
      {/if}
    </details>
  {/if}
{/if}

<style>
  .calculation-notes {
    margin-block-start: 0.375rem;
    font-size: 0.875rem;
  }
  .calculation-notes summary { cursor: pointer; }
  .calculation-notes p { margin: 0.5rem 0 0; }
</style>

