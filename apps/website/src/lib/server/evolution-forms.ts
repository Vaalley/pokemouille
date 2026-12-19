import type {
  EvolutionChainProjection,
  Language,
} from "../../../../../packages/pokemon-data/src/index.ts";
import type { EvolutionForm } from "../data/evolution-tree.ts";
import { LANGUAGES } from "../i18n/core.ts";

const FORM_CONDITIONS = ["evolved_pokemon_form_id", "required_pokemon_form_id"] as const;

/** Localized identities of every form an evolution condition in the chain names. */
export function projectEvolutionForms(
  nodes: EvolutionChainProjection["nodes"],
  forms: Record<Language, Record<number, EvolutionForm>>,
): Record<Language, Record<number, EvolutionForm>> {
  const projected: Record<Language, Record<number, EvolutionForm>> = { en: {}, fr: {}, ja: {} };
  for (const node of nodes)
    for (const method of node.methods)
      for (const key of FORM_CONDITIONS) {
        const id = method.conditions[key];
        if (typeof id !== "number" || !forms.en[id]) continue;
        for (const lang of LANGUAGES) projected[lang][id] = forms[lang][id]!;
      }
  return projected;
}
