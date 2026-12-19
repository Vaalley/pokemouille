import { error, json } from "@sveltejs/kit";
import { projectBreeding } from "#lib/server/breeding.ts";
import { getDataset } from "#lib/server/indexes.ts";
import type { EntryGenerator, RequestHandler } from "./$types";

export const prerender = true;
export const entries: EntryGenerator = async () => {
  const { manifest } = await getDataset();
  return Object.keys(manifest.files.pokemon).map((id) => ({
    revision: manifest.datasetRevision,
    id,
  }));
};
export const GET: RequestHandler = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== params.id)
    error(404, "Unknown species");
  const { manifest, indexes } = await getDataset();
  if (params.revision !== manifest.datasetRevision) error(404, "Unknown breeding snapshot");
  const projection = projectBreeding((await indexes()).breeding, id);
  if (!projection) error(404, "Unknown breeding snapshot");
  return json(projection, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
};
