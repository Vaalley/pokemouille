import { localize } from "../../../../../packages/pokemon-data/src/localization.ts";
import type { Language, Move } from "../../../../../packages/pokemon-data/src/types.ts";

/** Retention repairs must reproduce the prerendered preview byte for byte. */
export function projectMovePreviews(
  moves: readonly Pick<Move, "id" | "flavorTexts">[],
  lang: Language,
  versionGroupId: number,
) {
  const descriptions = moves.flatMap(({ id, flavorTexts }) => {
    const rows = flavorTexts.filter((row) => row.versionGroupId === versionGroupId);
    if (!rows.length) return [];
    const text = localize(
      rows.map((row) => ({ languageId: row.languageId, name: row.text })),
      lang,
      "",
    );
    return text.sourceLanguageId === null ? [] : [[id, text]];
  });
  return Object.fromEntries(descriptions);
}
