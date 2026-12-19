import type { Language, LocalizedText, Name } from "./types.ts";

export function assertLanguage(language: string): asserts language is Language {
  if (language !== "en" && language !== "fr" && language !== "ja")
    throw new Error(`Unknown language: ${language}`);
}

/** Display fallback and accepted resource search aliases use the same language chain. */
export const nameLanguages: Record<Language, readonly number[]> = {
  en: [9],
  fr: [5, 9],
  ja: [11, 1, 9],
};

export function localize(
  rows: readonly Name[],
  language: Language,
  identifier: string,
): LocalizedText {
  const preferred = nameLanguages[language];
  for (const languageId of preferred) {
    const row = rows.find((entry) => entry.languageId === languageId && entry.name.trim());
    if (row)
      return {
        text: row.name,
        requestedLanguage: language,
        sourceLanguageId: languageId,
        fallback: languageId !== preferred[0],
      };
  }
  return { text: identifier, requestedLanguage: language, sourceLanguageId: null, fallback: true };
}
