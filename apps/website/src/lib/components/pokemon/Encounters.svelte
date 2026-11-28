<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import type { NamedResource, PokemonReferences, PokemonVariety, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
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
  const stateMessage = $derived(locations.status === "rows" ? null : t(lang, `state.${locations.status}`, { game }));
  function name(resource: NamedResource) {
    return localize(resource.names, lang, resource.identifier);
  }
</script>

<section aria-labelledby="encounters-heading">
  <h2 id="encounters-heading">{t(lang, "heading")}</h2>
  <p class="game-scope">{t(lang, "game", { game })}</p>
  {#if stateMessage}
    <p>{stateMessage}</p>
    <p class="note">{t(lang, "limits")}</p>
  {:else}
    <details class="source-notes">
      <summary>{t(lang, "about")}</summary>
      {#if locations.variety}<p class="note">{t(lang, "scope", { variety: locations.variety.identifier })}</p>{/if}
      <p class="note">{t(lang, "rarityNote")}</p>
      <p class="note">{t(lang, "defaultNote")}</p>
      <p class="note">{t(lang, "limits")}</p>
    </details>
    <div class="encounter-groups">
      {#each locations.groups as group, index (`${group.location.id}:${group.area.id}:${group.method.id}`)}
        <details class="encounter-group" open={index === 0}>
          <summary>
            <span class="group-summary">
              <span class="group-location"><Localized text={name(group.location)} /></span>
              <span class="group-context">
                <span><Localized text={name(group.area)} /> · <Localized text={name(group.method)} /></span>
                <span class="group-count">{t(lang, "rowCount", { count: group.rows.length })}</span>
              </span>
            </span>
          </summary>
          <div class="group-body">
          <h3>
            <a href={resolve(`${lang}/location/${group.location.id}/?version=${encodeURIComponent(version)}` as PathnameWithSearchOrHash)}>
              <Localized text={name(group.location)} />
            </a>
          </h3>
          <p class="visually-hidden" id={`encounters-guide-${group.location.id}-${group.area.id}-${group.method.id}`}>
            <strong>{t(lang, "allRows", { count: group.rows.length })}</strong>
            <span>{t(lang, "scrollHint")}</span>
          </p>
          <div class="table-scroll" role="region" aria-label={`${name(group.location).text} · ${name(group.area).text} · ${t(lang, "table", { method: name(group.method).text })}`} aria-describedby={`encounters-guide-${group.location.id}-${group.area.id}-${group.method.id}`} use:scrollable>
            <table>
              <caption>{t(lang, "table", { method: name(group.method).text })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t(lang, "levels")}</th>
                  <th scope="col">{t(lang, "rarity")}</th>
                  <th scope="col">{t(lang, "conditions")}</th>
                  <th scope="col">{t(lang, "slot")}</th>
                </tr>
              </thead>
              <tbody>
                {#each group.rows as row (row.id)}
                  <tr>
                    <td class="numeric">{row.minLevel === row.maxLevel ? row.minLevel : `${row.minLevel}–${row.maxLevel}`}</td>
                    <td class="numeric">{row.slot.rarity}%</td>
                    <td>
                      {#if row.conditions.length > 0}
                        <ul class="conditions">
                          {#each row.conditions as condition (condition.id)}
                            <li>
                              <Localized text={name(condition.condition)} />:
                              <Localized text={name(condition)} />
                              <small>({t(lang, condition.isDefault ? "default" : "nonDefault")})</small>
                            </li>
                          {/each}
                        </ul>
                      {:else}
                        {t(lang, "noConditions")}
                      {/if}
                      {#if row.sourceCounts.conditions > row.conditions.length}
                        <p class="note">{t(lang, "incompleteConditions")}</p>
                      {/if}
                    </td>
                    <td class="source">
                      <span>{row.slot.slot === null ? t(lang, "slotUnknown") : t(lang, "slotNumber", { slot: row.slot.slot })}</span>
                      <small>{t(lang, "sourceSlot", { id: row.slot.id })} · {t(lang, "sourceRow", { id: row.id })}</small>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          </div>
        </details>
      {/each}
    </div>
  {/if}
</section>

<style>
  .table-scroll { max-height: min(30rem, 65dvh); overflow: auto; }
</style>
