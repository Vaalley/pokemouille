import { error } from "@sveltejs/kit";
import type { LocalizedText } from "../../../../../../packages/pokemon-data/src/index.ts";
import { compactNames } from "#lib/data/moveset.ts";
import type { ResourceEntry } from "#lib/data/resource-catalogue.ts";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import { getIndexes } from "#lib/server/indexes.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;
export const entries: EntryGenerator = () => LANGUAGES.map((lang) => ({ lang }));

/**
 * Localized names only: move choices, every variety that learns any move, and learn
 * methods. Learner rows stay in the per-move files the browser fetches on selection.
 */
export const load: PageServerLoad = async ({ params }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const lang = params.lang;
  const { resources, moves, learnMethods } = await getIndexes();
  const catalogue = resources[lang].move;
  const pokemon = new Map<number, LocalizedText>();
  const methodIds = new Set<number>();
  for (const move of catalogue.entries) {
    for (const { identity, learnsets } of moves.get(move.id) ?? []) {
      pokemon.set(identity.pokemonId, identity.names[lang]);
      for (const row of learnsets) methodIds.add(row.learnMethodId);
    }
  }
  return {
    moves: catalogue.entries.map((move): ResourceEntry => ({
      id: move.id,
      identifier: move.identifier,
      name: move.name,
      englishName: move.englishName,
      typeId: move.typeId,
    })),
    pokemon: compactNames(pokemon),
    methods: learnMethods[lang].filter((row) => methodIds.has(row.id)).sort((a, b) => a.id - b.id),
  };
};
