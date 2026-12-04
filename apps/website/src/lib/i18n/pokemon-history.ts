import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  "entries.summary": "All Pokédex entries ({count})",
  "entries.caption":
    "Pokédex entries by game, in release order. Games with identical text share a row.",
  "entries.games": "Games",
  "entries.entry": "Entry",
  "entries.selected": "selected game",
  "entries.empty": "No game has a Pokédex entry for this Pokémon in this language or English.",
  "history.heading": "Changes across generations",
  "history.none":
    "No type, base stat, effort value or ability change is recorded for this Pokémon.",
  "history.unknownIntroduction":
    "The source doesn’t establish when this form was introduced, so its values can’t be placed in generations.",
  "history.types": "Types",
  "history.stats": "Stat history",
  "history.effort": "{stat} (effort value)",
  "history.ability": "Ability {slot}",
  "history.hiddenAbility": "Hidden ability",
  "history.noAbility": "none",
  "history.unknown": "unknown",
  "history.single": "Gen {from}",
  "history.range": "Gen {from}–{to}",
  "history.open": "Gen {from}+",
  "history.current": "current",
  "history.special":
    "Generation I games use a single Special stat. Generation II replaced it with Sp. Atk and Sp. Def.",
  "compare.link": "Compare with other Pokémon",
};
const fr = {
  "entries.summary": "Toutes les entrées du Pokédex ({count})",
  "entries.caption":
    "Entrées du Pokédex par jeu, dans l’ordre de sortie. Les jeux au texte identique partagent une ligne.",
  "entries.games": "Jeux",
  "entries.entry": "Entrée",
  "entries.selected": "jeu sélectionné",
  "entries.empty": "Aucun jeu n’a d’entrée du Pokédex pour ce Pokémon en français ni en anglais.",
  "history.heading": "Évolutions au fil des générations",
  "history.none":
    "Aucun changement de type, de statistique de base, de points d’effort ou de talent n’est enregistré pour ce Pokémon.",
  "history.unknownIntroduction":
    "La source n’établit pas quand cette forme est apparue : ses valeurs ne peuvent pas être situées par génération.",
  "history.types": "Types",
  "history.stats": "Historique des statistiques",
  "history.effort": "{stat} (points d’effort)",
  "history.ability": "Talent {slot}",
  "history.hiddenAbility": "Talent caché",
  "history.noAbility": "aucun",
  "history.unknown": "inconnu",
  "history.single": "Gén. {from}",
  "history.range": "Gén. {from}–{to}",
  "history.open": "Gén. {from}+",
  "history.current": "actuel",
  "history.special":
    "Les jeux de 1re génération utilisent une seule statistique Spécial. La 2e génération l’a remplacée par Attaque Spéciale et Défense Spéciale.",
  "compare.link": "Comparer avec d’autres Pokémon",
} satisfies Record<keyof typeof en, string>;
const ja = {
  "entries.summary": "すべての図鑑の説明（{count}件）",
  "entries.caption": "ゲームごとの図鑑の説明（発売順）。同じ文章のゲームは1行にまとめています。",
  "entries.games": "ゲーム",
  "entries.entry": "説明",
  "entries.selected": "選択中のゲーム",
  "entries.empty": "このポケモンの図鑑の説明は、日本語でも英語でもどのゲームにもありません。",
  "history.heading": "世代ごとの変更",
  "history.none": "このポケモンのタイプ・種族値・努力値・特性の変更は記録されていません。",
  "history.unknownIntroduction":
    "このすがたの初登場がデータソースで確認できないため、値を世代ごとに示せません。",
  "history.types": "タイプ",
  "history.stats": "能力値の履歴",
  "history.effort": "{stat}（努力値）",
  "history.ability": "特性{slot}",
  "history.hiddenAbility": "隠れ特性",
  "history.noAbility": "なし",
  "history.unknown": "不明",
  "history.single": "第{from}世代",
  "history.range": "第{from}〜{to}世代",
  "history.open": "第{from}世代以降",
  "history.current": "現在",
  "history.special":
    "第1世代のゲームでは「とくしゅ」がひとつの能力です。第2世代で「とくこう」と「とくぼう」に分かれました。",
  "compare.link": "ほかのポケモンと比較",
} satisfies Record<keyof typeof en, string>;

export const t = createTranslator({ en, fr, ja } satisfies Record<
  Language,
  Record<keyof typeof en, string>
>);

const ROMAN: [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

/** Generation number as written in each language: Roman numerals in en/fr, digits in ja. */
export function generationNumeral(lang: Language, generationId: number): string {
  if (lang === "ja") return String(generationId);
  let rest = generationId;
  let numeral = "";
  for (const [value, symbol] of ROMAN) for (; rest >= value; rest -= value) numeral += symbol;
  return numeral;
}

/** "Gen II–V", "Gen VI+" (open: the range reaches the latest generation). */
export function generationRange(lang: Language, from: number, to: number, open: boolean): string {
  const params = { from: generationNumeral(lang, from), to: generationNumeral(lang, to) };
  return t(lang, open ? "history.open" : from === to ? "history.single" : "history.range", params);
}
