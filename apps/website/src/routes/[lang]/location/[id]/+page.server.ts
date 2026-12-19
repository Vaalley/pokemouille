import { error } from "@sveltejs/kit";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import { getIndexes } from "#lib/server/indexes.ts";
import { projectLocationPage } from "#lib/server/locations.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;

export const entries: EntryGenerator = async () => {
  const ids = [...(await getIndexes()).locations.keys()].sort((a, b) => a - b);
  return LANGUAGES.flatMap((lang) => ids.map((id) => ({ lang, id: String(id) })));
};

export const load: PageServerLoad = async ({ params }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== params.id) {
    error(404, "Unknown location");
  }
  const { locations, references } = await getIndexes();
  const entry = locations.get(id);
  if (!entry) error(404, "Unknown location");
  return {
    encounters: projectLocationPage(
      entry,
      references.regions,
      references.encounterCoverage,
      params.lang,
    ),
  };
};
