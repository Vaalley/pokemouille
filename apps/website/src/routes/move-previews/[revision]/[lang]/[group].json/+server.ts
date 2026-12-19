import { error, json } from "@sveltejs/kit";
import { projectMovePreviews } from "#lib/data/move-previews.ts";
import { isLanguage, LANGUAGES } from "#lib/i18n/core.ts";
import { getDataset } from "#lib/server/indexes.ts";
import type { EntryGenerator, RequestHandler } from "./$types";

export const prerender = true;
export const entries: EntryGenerator = async () => {
  const { manifest, references } = await getDataset();
  return references.versionGroups.flatMap(({ id }) =>
    LANGUAGES.map((lang) => ({ revision: manifest.datasetRevision, lang, group: String(id) })),
  );
};

export const GET: RequestHandler = async ({ params }) => {
  const { revision, lang, group } = params;
  if (!isLanguage(lang)) error(404, "Unknown language");
  const { manifest, references } = await getDataset();
  if (
    revision !== manifest.datasetRevision ||
    !references.versionGroups.some(({ id }) => String(id) === group)
  )
    error(404, "Unknown move description snapshot");
  return json(projectMovePreviews(references.moves, lang, Number(group)));
};
