<script lang="ts">
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { captureChance, eggSteps, type MechanicsGame } from "#lib/data/stat-formulas.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { reasonText } from "#lib/i18n/pokemon.ts";
  import { t as calc } from "#lib/i18n/stat-calc.ts";
  import { t as dex } from "#lib/i18n/regional-dex.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    speciesFacts,
    regionalDexNumbers,
    game,
    mechanicsGame,
  }: {
    lang: Language;
    speciesFacts: ResolvedPokemon["speciesFacts"];
    regionalDexNumbers: ResolvedPokemon["regionalDexNumbers"];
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

<div>
  <h2>{dex(lang, "heading", { game })}</h2>
  {#if regionalDexNumbers.status === "available"}
    <dl>
      {#each regionalDexNumbers.value as entry (entry.pokedexId)}
        <dt><Localized text={entry.name} /></dt>
        <dd>{integer.format(entry.number)}</dd>
      {/each}
    </dl>
  {:else if regionalDexNumbers.reason === "The source lists this species in no regional Pokédex of the selected game"}
    <p>{dex(lang, "noEntry")}</p>
  {:else if regionalDexNumbers.reason === "The source maps no regional Pokédex to the selected game"}
    <p>{dex(lang, "noMapped")}</p>
  {:else}
    <p>{reasonText(lang, regionalDexNumbers.reason)}</p>
  {/if}
  <p class="note">{dex(lang, "scope")}</p>
  {#if speciesFacts.status === "available" && capture}
    <h2>{calc(lang, "calcHeading", { game })}</h2>
    <dl>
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
      <dt>{calc(lang, "eggSteps")}</dt>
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
    </dl>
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
  {/if}
</div>

