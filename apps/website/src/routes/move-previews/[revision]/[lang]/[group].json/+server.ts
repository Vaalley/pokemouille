import { error, json } from "@sveltejs/kit";
import { localize } from "../../../../../../../../packages/pokemon-data/src/localization.ts";
import type { ReferenceData } from "../../../../../../../../packages/pokemon-data/src/index.ts";
import { isLanguage, LANGUAGES } from "#lib/i18n/core.ts";
import { createSnapshotCache, readDataJson } from "#lib/server/snapshot.ts";
import type { EntryGenerator, RequestHandler } from "./$types";

const getSnapshot = createSnapshotCache(async (manifest) => {
  const references = await readDataJson<ReferenceData>(manifest.files.references.path);
  return {
    revision: manifest.datasetRevision,
    groups: new Set(references.versionGroups.map(({ id }) => String(id))),
    moves: references.moves.map(({ id, flavorTexts }) => ({ id, flavorTexts })),
  };
});

export const prerender = true;
export const entries: EntryGenerator = async () => {
  const { revision, groups } = await getSnapshot();
  return Array.from(groups).flatMap((group) =>
    LANGUAGES.map((lang) => ({ revision, lang, group })),
  );
};

export const GET: RequestHandler = async ({ params }) => {
  const { revision, lang, group } = params;
  if (!isLanguage(lang)) error(404, "Unknown language");
  const snapshot = await getSnapshot();
  if (revision !== snapshot.revision || !snapshot.groups.has(group))
    error(404, "Unknown move description snapshot");
  const versionGroupId = Number(group);
  const descriptions = snapshot.moves.flatMap(({ id, flavorTexts }) => {
    const rows = flavorTexts.filter((row) => row.versionGroupId === versionGroupId);
    if (!rows.length) return [];
    const text = localize(
      rows.map((row) => ({ languageId: row.languageId, name: row.text })),
      lang,
      "",
    );
    return text.sourceLanguageId === null ? [] : [[id, text]];
  });
  return json(Object.fromEntries(descriptions));
};
