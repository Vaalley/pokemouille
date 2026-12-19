import { error } from "@sveltejs/kit";
import { localize } from "../../../../../../../packages/pokemon-data/src/localization.ts";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import { versionGroupName } from "#lib/i18n/pokemon.ts";
import { getDataset } from "#lib/server/indexes.ts";
import { projectRelatedPokemon } from "#lib/server/catalogue.ts";
import { projectMachines } from "#lib/data/machines.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;

export const entries: EntryGenerator = async () => {
  const { references } = await getDataset();
  return LANGUAGES.flatMap((lang) =>
    references.moves.map((move) => ({ lang, id: String(move.id) })),
  );
};

export const load: PageServerLoad = async ({ params }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const lang = params.lang;
  const { references: refs, indexes } = await getDataset();
  const move = refs.moves.find((row) => String(row.id) === params.id);
  if (!move) error(404, "Unknown move");
  const name = localize(move.names, lang, move.identifier);
  const type = refs.types.find((row) => row.id === move.typeId);
  const effect = (key: "effect" | "shortEffect") => {
    const text = localize(
      move.effects.map((row) => ({
        languageId: row.languageId,
        name: row[key].replaceAll(
          "$effect_chance",
          move.effectChance === null ? "?" : String(move.effectChance),
        ),
      })),
      lang,
      "",
    );
    return text.sourceLanguageId === null ? null : text;
  };
  return {
    id: move.id,
    related: projectRelatedPokemon(await indexes(), "move", move.id, lang),
    machines: projectMachines(refs, lang, { kind: "move", id: move.id }),
    move: {
      target: move.target,
      attributes: move.attributes,
      statChanges: move.statChanges,
      meta: move.meta,
    },
    stats: refs.stats,
    name,
    generationId: move.generationId,
    typeId: move.typeId,
    type: type ? localize(type.names, lang, type.identifier) : null,
    damageClassId: move.damageClassId,
    power: move.power,
    accuracy: move.accuracy,
    pp: move.pp,
    priority: move.priority,
    effectChance: move.effectChance,
    effect: effect("effect"),
    shortEffect: effect("shortEffect"),
    descriptions: refs.versionGroups
      .toSorted((a, b) => a.order - b.order || a.id - b.id)
      .flatMap((group) => {
        const rows = move.flavorTexts.filter((row) => row.versionGroupId === group.id);
        if (rows.length === 0) return [];
        const text = localize(
          rows.map((row) => ({ languageId: row.languageId, name: row.text })),
          lang,
          "",
        );
        return text.sourceLanguageId === null
          ? []
          : [
              {
                id: group.id,
                games: versionGroupName(lang, refs.versions, group.id),
                text,
              },
            ];
      }),
  };
};
