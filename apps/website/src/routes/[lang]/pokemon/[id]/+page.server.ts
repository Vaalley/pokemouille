import { error } from "@sveltejs/kit";
import { localize } from "../../../../../../../packages/pokemon-data/src/localization.ts";
import { datasetFiles } from "../../../../../../../packages/pokemon-data/src/index.ts";
import { getDataset, getIndexes } from "#lib/server/indexes.ts";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;

export const entries: EntryGenerator = async () => {
  const { manifest } = await getDataset();
  const ids = Object.keys(manifest.files.pokemon);
  return LANGUAGES.flatMap((lang) => ids.map((id) => ({ lang, id })));
};

// Only game- and form-independent identity: a static page cannot know the visitor's game.
export const load: PageServerLoad = async ({ params, locals }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const lang = params.lang;
  const speciesId = Number(params.id);
  const { positions, pokemon, evolutions } = await getIndexes();
  const position = String(speciesId) === params.id ? positions.get(speciesId) : undefined;
  if (position === undefined) error(404, "Unknown Pokémon");
  const summary = pokemon[position]!;
  const identity = (index: number) => {
    const row = pokemon[index];
    return row
      ? {
          speciesId: row.id,
          name: localize(row.names, lang, row.identifier),
          generationId: row.generationId,
        }
      : null;
  };
  const genus = localize(summary.genera, lang, "");
  const chainId = summary.evolutionChainId;
  // hooks.server.ts turns these into preload hints for the document's first data requests.
  locals.dataPreloads = [
    datasetFiles.details(speciesId),
    datasetFiles.pokemonReferences,
    ...(chainId === null ? [] : [datasetFiles.evolution(chainId)]),
  ];
  if (summary.artwork) locals.artworkPreload = summary.artwork;
  return {
    speciesId,
    evolutionChainId: chainId,
    name: localize(summary.names, lang, summary.identifier),
    genus: genus.sourceLanguageId === null ? null : genus,
    generationId: summary.generationId,
    isLegendary: summary.isLegendary,
    isMythical: summary.isMythical,
    previous: identity(position - 1),
    next: identity(position + 1),
    evolutionForms: chainId === null ? {} : evolutions.chainForms.get(chainId)![lang],
  };
};
