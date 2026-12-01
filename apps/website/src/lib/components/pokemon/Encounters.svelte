<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { NamedResource, PokemonReferences, PokemonVariety, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { resolveEncounters } from "#lib/data/encounters.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/encounters.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    varieties,
    pokemon,
    version,
    references,
    game,
  }: {
    lang: Language;
    varieties: PokemonVariety[];
    pokemon: Pick<ResolvedPokemon, "pokemonId" | "status">;
    version: string;
    references: Pick<PokemonReferences, "versions" | "encounterCoverage">;
    game: string;
  } = $props();

  const locations = $derived(resolveEncounters({ varieties, pokemon, version, references }));
  const places = $derived.by(() => {
    const byId = new Map<number, { location: NamedResource; groups: typeof locations.groups; count: number }>();
    for (const group of locations.groups) {
      const place = byId.get(group.location.id);
      if (place) {
        place.groups.push(group);
        place.count += group.rows.length;
      } else {
        byId.set(group.location.id, { location: group.location, groups: [group], count: group.rows.length });
      }
    }
    return [...byId.values()];
  });
  const stateMessage = $derived(locations.status === "rows" ? null : t(lang, `state.${locations.status}`, { game }));
  function name(resource: NamedResource) {
    return localize(resource.names, lang, resource.identifier);
  }
</script>

<section aria-labelledby="encounters-heading">
  <header>
    <h2 id="encounters-heading">{t(lang, "heading")}</h2>
    <span class="game">{game}</span>
  </header>
  {#if stateMessage}
    <p class="empty">{stateMessage}</p>
  {:else}
    {#key `${version}:${pokemon.pokemonId}`}
      {#each places as { location, groups, count }, index (location.id)}
        {@const locationName = name(location)}
        <details class="place" open={index === 0}>
          <summary>
            <span class="chevron" aria-hidden="true"></span>
            <span class="location-name"><Localized text={locationName} /></span>
            <span class="count">{t(lang, "rowCount", { count })}</span>
          </summary>
          <div class="place-body">
            {#each groups as group (`${group.area.id}:${group.method.id}`)}
              {@const area = name(group.area)}
              <table>
                <caption>
                  {#if area.text !== locationName.text}
                    <Localized text={area} /><span aria-hidden="true"> · </span>
                  {/if}
                  <Localized text={name(group.method)} />
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t(lang, "levels")}</th>
                    <th scope="col">{t(lang, "rarity")}</th>
                    <th scope="col">{t(lang, "conditions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {#each group.rows as row (row.id)}
                    <tr>
                      <td class="numeric">{row.minLevel === row.maxLevel ? row.minLevel : `${row.minLevel}–${row.maxLevel}`}</td>
                      <td class="numeric">{row.slot.rarity}%</td>
                      <td>
                        {#if row.conditions.length > 0}
                          <ul class="conditions" role="list">
                            {#each row.conditions as condition (condition.id)}
                              <li>
                                <span class="muted"><Localized text={name(condition.condition)} />:</span>
                                <Localized text={name(condition)} />
                                <small>({t(lang, condition.isDefault ? "default" : "nonDefault")})</small>
                              </li>
                            {/each}
                          </ul>
                        {:else}
                          <span class="muted">{t(lang, "noConditions")}</span>
                        {/if}
                        {#if row.sourceCounts.conditions > row.conditions.length}
                          <p class="muted">{t(lang, "incompleteConditions")}</p>
                        {/if}
                        <details class="source">
                          <summary>{row.slot.slot === null ? t(lang, "slotUnknown") : t(lang, "slotNumber", { slot: row.slot.slot })}</summary>
                          <span>{t(lang, "sourceSlot", { id: row.slot.id })} · {t(lang, "sourceRow", { id: row.id })}</span>
                        </details>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/each}
            <a class="location-link" href={resolve(`${lang}/location/${location.id}/?version=${encodeURIComponent(version)}` as PathnameWithSearchOrHash)}>{t(lang, "viewLocation")}</a>
          </div>
        </details>
      {/each}
    {/key}
  {/if}
  <details class="source-notes">
    <summary>{t(lang, "about")}</summary>
    {#if !stateMessage}
      {#if locations.variety}<p>{t(lang, "scope", { variety: locations.variety.identifier })}</p>{/if}
      <p>{t(lang, "rarityNote")}</p>
      <p>{t(lang, "defaultNote")}</p>
    {/if}
    <p>{t(lang, "limits")}</p>
  </details>
</section>

<style>
  section {
    max-inline-size: 55rem;
    margin-block: 1.5rem;
    border: var(--border-width) solid var(--border-strong);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    padding: var(--data-padding);
  }
  h2 { margin: 0; font: 1.25rem / 1.25 var(--font-display); }
  .game, .location-name { font: 1rem / 1.25 var(--font-display); }
  .game, .count, .source, .source-notes, .muted, small { color: var(--muted); }
  .count, .source, .source-notes { font-size: var(--data-label-size); }
  .place, .empty, .source-notes {
    border-block-start: var(--border-width) solid var(--border);
  }
  summary { cursor: pointer; }
  .place > summary {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.75rem;
    padding: var(--data-padding);
    list-style: none;
  }
  .place > summary::-webkit-details-marker { display: none; }
  .place > summary:hover, .place > summary:focus-visible { background: var(--accent-soft); }
  .chevron {
    width: 0.42rem;
    height: 0.42rem;
    border: solid currentColor;
    border-width: 0 var(--border-width) var(--border-width) 0;
    transform: rotate(-45deg);
  }
  .place[open] > summary .chevron { transform: rotate(45deg); }
  .place-body { padding: var(--data-padding); padding-block-start: 0; }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  table + table { margin-block-start: 0.75rem; }
  caption {
    padding: 0.375rem 0.5rem;
    background: var(--accent-soft);
    color: var(--page-text);
    text-align: start;
    font-weight: 600;
  }
  th, td { padding: 0.375rem 0.5rem; text-align: start; vertical-align: top; }
  th:first-child { width: 5rem; }
  th:nth-child(2) { width: 8rem; }
  tbody tr:last-child td { border-block-end: 0; }
  .numeric { font-variant-numeric: tabular-nums; }
  .conditions { margin: 0; padding: 0; list-style: none; }
  .source { margin-block-start: 0.25rem; }
  .source summary { width: fit-content; }
  .source-notes, .empty { margin: 0; padding: var(--data-padding); }
  .source-notes p { margin: 0.5rem 0 0; }
  .location-link { display: inline-block; margin-block-start: 0.5rem; font-size: 0.875rem; }
  @media (max-width: 36rem) {
    th:first-child { width: 3.75rem; }
    th:nth-child(2) { width: 5rem; }
    .place > summary { grid-template-columns: auto minmax(0, 1fr); row-gap: 0.25rem; }
    .count { grid-column: 2; }
  }
</style>
