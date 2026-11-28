<script lang="ts">
  import type {
    FlavorText,
    PokemonReferences,
    ResolvedPokemon,
  } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { scrollable } from "#lib/actions/scrollable.ts";
  import { dexEntries } from "#lib/data/pokemon-history.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t as historyT } from "#lib/i18n/pokemon-history.ts";
  import { reasonText, t, versionName } from "#lib/i18n/pokemon.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    flavorText,
    flavorTexts,
    references,
    versionId,
    formShared,
  }: {
    lang: Language;
    flavorText: ResolvedPokemon["flavorText"];
    /** Every species entry; the source records them per species, not per form. */
    flavorTexts: readonly FlavorText[];
    references: Pick<PokemonReferences, "versions" | "versionGroups">;
    /** Exact selected version, marked in the list. */
    versionId: number;
    /** A non-default form is selected: say that it shares the species' entries. */
    formShared: boolean;
  } = $props();

  const entries = $derived(dexEntries(flavorTexts, references, lang));
</script>

<section aria-labelledby="dex-heading">
  <h2 id="dex-heading">{t(lang, "dex.heading")}</h2>
  {#if flavorText.status === "missing"}
    <p>{reasonText(lang, flavorText.reason)}</p>
  {/if}
  <details>
    <summary>{historyT(lang, "entries.summary", { count: entries.length })}</summary>
    <p class="note">{historyT(lang, "entries.scope")}</p>
    {#if formShared}
      <p class="note">{historyT(lang, "entries.form")}</p>
    {/if}
    {#if entries.length}
      <div class="entries-scroll" role="region" aria-label={historyT(lang, "entries.summary", { count: entries.length })} use:scrollable>
      <table>
        <caption>{historyT(lang, "entries.caption")}</caption>
        <thead>
          <tr>
            <th scope="col">{historyT(lang, "entries.games")}</th>
            <th scope="col">{historyT(lang, "entries.entry")}</th>
          </tr>
        </thead>
        <tbody>
          {#each entries as entry (entry.versions[0]!.id)}
            {@const selected = entry.versions.some((version) => version.id === versionId)}
            <tr class:selected>
              <th scope="row">
                <span class="entry-games">
                  {#each entry.versions as version (version.id)}
                    <span class="game-label">{versionName(lang, version)}</span>
                  {/each}
                </span>
                {#if selected}<small class="selected-label">{historyT(lang, "entries.selected")}</small>{/if}
              </th>
              <td><Localized text={entry.text} /></td>
            </tr>
          {/each}
        </tbody>
      </table>
      </div>
    {:else}
      <p>{historyT(lang, "entries.empty")}</p>
    {/if}
  </details>
</section>

<style>
  .entries-scroll { max-height: min(32rem, 70dvh); overflow: auto; }
</style>
