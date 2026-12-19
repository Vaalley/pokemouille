import { error } from "@sveltejs/kit";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import { getIndexes } from "#lib/server/indexes.ts";
import { projectLocationCatalogue } from "#lib/server/locations.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;
export const entries: EntryGenerator = () => LANGUAGES.map((lang) => ({ lang }));
export const load: PageServerLoad = async ({ params }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const { locations, references } = await getIndexes();
  return {
    catalogue: projectLocationCatalogue(locations.values(), references.regions, params.lang),
  };
};
