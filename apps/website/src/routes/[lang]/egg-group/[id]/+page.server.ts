import { error } from "@sveltejs/kit";
import { LANGUAGES, isLanguage } from "#lib/i18n/core.ts";
import { projectEggGroupMembers } from "#lib/server/breeding.ts";
import { getDataset } from "#lib/server/indexes.ts";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const prerender = true;
export const entries: EntryGenerator = async () => {
  const { eggGroups } = (await getDataset()).references;
  return LANGUAGES.flatMap((lang) => eggGroups.map((group) => ({ lang, id: String(group.id) })));
};
export const load: PageServerLoad = async ({ params }) => {
  if (!isLanguage(params.lang)) error(404, "Unknown language");
  const id = Number(params.id);
  const { references, indexes } = await getDataset();
  const groups = references.eggGroups;
  const group = groups.find((entry) => entry.id === id);
  if (!group || String(id) !== params.id) error(404, "Unknown egg group");
  const members = projectEggGroupMembers((await indexes()).breeding, id);
  return { lang: params.lang, group, groups, members };
};
