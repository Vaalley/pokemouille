<script lang="ts">
  import type {
    PokemonReferences,
    SpeciesRecord,
  } from "../../../../../../packages/pokemon-data/src/index.ts";
  import {
    hasRecordedChange,
    pokemonHistory,
    type PokemonHistory,
    type Segment,
  } from "#lib/data/pokemon-history.ts";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import type { Language } from "#lib/i18n/core.ts";
  import { generationRange, t as historyT } from "#lib/i18n/pokemon-history.ts";
  import { t } from "#lib/i18n/pokemon.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    record,
    references,
    form,
  }: {
    lang: Language;
    record: SpeciesRecord;
    references: PokemonReferences;
    form?: string;
  } = $props();

  const history = $derived(pokemonHistory(record, references, {
    language: lang,
    ...(form === undefined ? {} : { form }),
  }));
  const latest = $derived(history.generations.at(-1));
  function varies<T>(segments: readonly Segment<T>[], key: (value: T) => string | number) {
    let first: string | number | undefined;
    for (const { value } of segments) {
      if (value === null) continue;
      const current = key(value);
      if (first === undefined) first = current;
      else if (current !== first) return true;
    }
    return false;
  }

  const typesChanged = $derived(varies(history.types, (types) => types.map(({ id }) => id).join(",")));
  const abilities = $derived(history.abilities.filter(({ segments }) => varies(segments, (value) => value === "none" ? value : value.id)));
  const stats = $derived(history.stats.flatMap((stat) => {
    const baseChanged = varies(stat.base, (value) => value);
    const effortChanged = varies(stat.effort, (value) => value);
    return baseChanged || effortChanged ? [{ ...stat, baseChanged, effortChanged }] : [];
  }));
  const changed = $derived(hasRecordedChange(history));
  const integer = $derived(new Intl.NumberFormat(lang));
  type TimelineValue = number | NonNullable<
    PokemonHistory["types"][number]["value"] | PokemonHistory["abilities"][number]["segments"][number]["value"]
  >;
</script>

{#snippet timeline(segments: Segment<TimelineValue>[])}
  <ol class="timeline" role="list">
    {#each segments as segment (segment.from)}
      <li>
        <span class="range">{generationRange(lang, segment.from, segment.to, segment.to === latest)}</span>
        <strong>
          {#if segment.value === null}
            {historyT(lang, "history.unknown")}
          {:else if typeof segment.value === "number"}
            {integer.format(segment.value)}
          {:else if segment.value === "none"}
            {historyT(lang, "history.noAbility")}
          {:else if Array.isArray(segment.value)}
            {#each segment.value as type, index (type.id)}{#if index > 0} / {/if}<TypeBadge typeId={type.id} name={type.name} linked={false} embedded />{/each}
          {:else}
            <Localized text={segment.value.name} />
          {/if}
        </strong>
      </li>
    {/each}
  </ol>
{/snippet}

<section aria-labelledby="history-heading">
  <h2 id="history-heading">{historyT(lang, "history.heading")}</h2>
  {#if !history.generations.length}
    <p class="empty">{historyT(lang, "history.unknownIntroduction")}</p>
  {:else}
    {#if changed}
      <dl class="changes">
        {#if typesChanged}
          <div class="change">
            <dt>{historyT(lang, "history.types")}</dt>
            <dd>
              {@render timeline(history.types)}
            </dd>
          </div>
        {/if}
        {#each abilities as ability (ability.slot)}
          <div class="change">
            <dt>{historyT(lang, ability.isHidden ? "history.hiddenAbility" : "history.ability", { slot: ability.slot })}</dt>
            <dd>
              {@render timeline(ability.segments)}
            </dd>
          </div>
        {/each}
        {#each stats as stat (stat.id)}
          {#each ["base", "effort"] as field (field)}
            {#if field === "base" ? stat.baseChanged : stat.effortChanged}
              <div class="change">
                <dt>
                  <span>{#if stat.id === 9 && stat.name.sourceLanguageId === null}{t(lang, "stat.special")}{:else}<Localized text={stat.name} />{/if}</span>
                  <small>{t(lang, field === "base" ? "stats.heading" : "stats.effort")}</small>
                </dt>
                <dd>{@render timeline(field === "base" ? stat.base : stat.effort)}</dd>
              </div>
            {/if}
          {/each}
        {/each}
      </dl>
    {:else}
      <p class="empty">{historyT(lang, "history.none")}</p>
    {/if}
    {#if history.generations.includes(1)}
      <footer class="history-note"><p>{historyT(lang, "history.special")}</p></footer>
    {/if}
  {/if}
</section>

<style>
  section {
    max-inline-size: 55rem;
    margin-block: 1.5rem;
    border: var(--border-width) solid var(--border-strong);
  }
  h2 {
    margin: 0;
    padding: var(--data-padding);
    font: 1.25rem / 1.25 var(--font-display);
  }
  .changes { margin: 0; }
  .change {
    display: grid;
    grid-template-columns: minmax(0, 10rem) minmax(0, 1fr);
    align-items: start;
    gap: 0.5rem 1rem;
    padding: var(--data-padding);
    border-block-start: var(--border-width) solid var(--border);
  }
  .change dt { font-weight: 600; }
  .change small { display: block; color: var(--muted); font-weight: 400; }
  .change dd { margin: 0; }
  .timeline {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .timeline li {
    display: grid;
    gap: 0.125rem;
    padding: 0.25rem 0.5rem;
    border: var(--border-width) solid var(--border);
  }
  .range { color: var(--muted); font: 0.875rem / 1.25 var(--font-display); }
  .timeline strong { font-size: 0.875rem; font-variant-numeric: tabular-nums; }
  .empty, .history-note {
    margin: 0;
    padding: var(--data-padding);
    border-block-start: var(--border-width) solid var(--border);
  }
  .history-note { color: var(--muted); font-size: var(--data-label-size); }
  .history-note p { margin: 0; }
  @media (max-width: 36rem) {
    .change { grid-template-columns: minmax(0, 1fr); }
  }
</style>
