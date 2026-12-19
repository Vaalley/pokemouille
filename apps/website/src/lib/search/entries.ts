import type {
  Language,
  LocalizedText,
  NamedResource,
  SearchEntry,
  SearchReferences,
} from "../../../../../packages/pokemon-data/src/index.ts";
import { localize, nameLanguages } from "../../../../../packages/pokemon-data/src/localization.ts";

export type PokemonSearchEntry = SearchEntry & { kind: "pokemon"; id: number; key: string };
interface ResourceSearchEntryBase {
  id: number;
  key: string;
  name: LocalizedText;
  identifier: string;
  aliases: string[];
}
type ResourceSearchEntry = ResourceSearchEntryBase &
  ({ kind: "move"; typeId: number } | { kind: "ability" | "item" });
export type GlobalSearchEntry = PokemonSearchEntry | ResourceSearchEntry;

export function buildSearchEntries(
  pokemon: readonly SearchEntry[],
  references: SearchReferences,
  lang: Language,
): GlobalSearchEntry[] {
  const entries: GlobalSearchEntry[] = pokemon.map((entry) => ({
    ...entry,
    kind: "pokemon",
    id: entry.speciesId,
    key: `pokemon:${entry.pokemonId}:${entry.formId}`,
  }));
  const languages = nameLanguages[lang];
  const resourceEntry = (kind: ResourceSearchEntry["kind"], resource: NamedResource) => ({
    id: resource.id,
    key: `${kind}:${resource.id}`,
    identifier: resource.identifier,
    name: localize(resource.names, lang, resource.identifier),
    aliases: [
      resource.identifier,
      ...resource.names
        .filter((row) => languages.includes(row.languageId) && row.name.trim())
        .map((row) => row.name),
    ],
  });
  for (const move of references.moves) {
    entries.push({ ...resourceEntry("move", move), kind: "move", typeId: move.typeId });
  }
  for (const kind of ["ability", "item"] as const) {
    for (const resource of kind === "ability" ? references.abilities : references.items) {
      entries.push({ ...resourceEntry(kind, resource), kind });
    }
  }
  return entries;
}
