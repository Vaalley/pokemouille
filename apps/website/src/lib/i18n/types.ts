import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  heading: "Type matchups",
  defensive: "Defensive matchups",
  offensive: "Offensive matchups",
  attacking: "{type} attacks",
  selectionHeading: "Defending types",
  neutral: "Neutral",
  chartNavigation:
    "Scroll the chart horizontally to compare attacking types. Defending types stay pinned on the left.",
  first: "First type",
  second: "Second type (optional)",
  choose: "Choose a type",
  reset: "Reset types",
  intro:
    "Pick one or two types to see which Pokémon have them, how they take damage, and how hard their attacks hit in the selected game.",
  empty: "Pick a type to see matching Pokémon and type matchups.",
  invalid:
    "This type selection isn’t valid. Choose up to two different standard types (IDs 1 to 18).",
  loading: "Loading type matchups…",
  javascript: "Turn on JavaScript to load the types and game from the link.",
  error: "Couldn’t load type data.",
  retry: "Retry",
  weaknesses: "Weaknesses",
  resistances: "Resistances",
  immunities: "Immunities",
  none: "None",
  superEffective: "Super effective against",
  notVeryEffective: "Not very effective against",
  noEffect: "No effect on",
  pokemonHeading: "Pokémon with these types",
  pokemonCount: "{count} Pokémon",
  pokemonEmpty: "No Pokémon or forms have these types in the selected game.",
  introductionGap:
    "{count} matching Pokémon or forms are hidden because our data doesn’t say when they were introduced.",
  typeGap:
    "{count} Pokémon or forms that may be in this game have no type data here, so they can’t be sorted by type.",
  unavailable:
    "At least one selected type didn’t exist in this game’s generation, or there’s no chart for this generation, so no matchups are shown.",
};
const fr = {
  heading: "Affinités des types",
  defensive: "Affinités défensives",
  offensive: "Affinités offensives",
  attacking: "Attaques de type {type}",
  selectionHeading: "Types défensifs",
  neutral: "Neutre",
  chartNavigation:
    "Faites défiler la table horizontalement pour comparer les types d’attaque. Les types défensifs restent visibles à gauche.",
  first: "Premier type",
  second: "Second type (facultatif)",
  choose: "Choisir un type",
  reset: "Réinitialiser les types",
  intro:
    "Choisissez un ou deux types pour voir les Pokémon qui les ont, les dégâts qu’ils subissent et l’efficacité de leurs attaques dans le jeu sélectionné.",
  empty: "Choisissez un type pour voir les Pokémon correspondants et les affinités.",
  invalid:
    "Cette sélection de types n’est pas valide. Choisissez au plus deux types standards différents (identifiants 1 à 18).",
  loading: "Chargement des affinités…",
  javascript: "Activez JavaScript pour charger les types et le jeu indiqués dans le lien.",
  error: "Impossible de charger les types.",
  retry: "Réessayer",
  weaknesses: "Faiblesses",
  resistances: "Résistances",
  immunities: "Immunités",
  none: "Aucune",
  superEffective: "Super efficace contre",
  notVeryEffective: "Pas très efficace contre",
  noEffect: "Aucun effet sur",
  pokemonHeading: "Pokémon de ces types",
  pokemonCount: "{count} Pokémon",
  pokemonEmpty: "Aucun Pokémon ni aucune forme n’a ces types dans le jeu sélectionné.",
  introductionGap:
    "{count} Pokémon ou formes correspondants sont masqués : nos données ne disent pas quand ils sont apparus.",
  typeGap:
    "{count} Pokémon ou formes peut-être présents dans ce jeu n’ont pas de données de type ici et ne peuvent pas être classés.",
  unavailable:
    "Au moins un des types sélectionnés n’existait pas dans la génération de ce jeu, ou il n’y a pas de table pour cette génération : aucune affinité n’est affichée.",
} satisfies Record<keyof typeof en, string>;
const ja = {
  heading: "タイプ相性",
  defensive: "防御の相性",
  offensive: "攻撃の相性",
  attacking: "{type}タイプのわざ",
  selectionHeading: "防御タイプ",
  neutral: "等倍",
  chartNavigation:
    "表を横にスクロールすると各攻撃タイプを比較できます。防御タイプは左端に固定されます。",
  first: "タイプ1",
  second: "タイプ2（任意）",
  choose: "タイプを選択",
  reset: "タイプをリセット",
  intro:
    "タイプを1つか2つ選ぶと、そのタイプを持つポケモン、選択したゲームで受けるダメージ、与えるダメージの倍率が表示されます。",
  empty: "タイプを選ぶと、該当するポケモンとタイプ相性が表示されます。",
  invalid: "このタイプ指定は無効です。異なる通常タイプを2つまで選んでください（ID 1から18）。",
  loading: "タイプ相性を読み込み中…",
  javascript: "リンクのタイプとゲームを読み込むにはJavaScriptを有効にしてください。",
  error: "タイプデータを読み込めませんでした。",
  retry: "再試行",
  weaknesses: "弱点",
  resistances: "耐性",
  immunities: "無効",
  none: "なし",
  superEffective: "効果抜群",
  notVeryEffective: "いまひとつ",
  noEffect: "効果なし",
  pokemonHeading: "このタイプのポケモン",
  pokemonCount: "{count} 匹・フォルム",
  pokemonEmpty: "選択したゲームで、このタイプを持つポケモン・フォルムはいません。",
  introductionGap: "該当する{count}匹・フォルムは、データに登場時期がないため表示していません。",
  typeGap:
    "このゲームにいる可能性のある{count}匹・フォルムは、タイプのデータがないため分類できません。",
  unavailable:
    "選択したタイプのいずれかがこのゲームの世代に存在しないか、この世代の相性表がないため、相性は表示されません。",
} satisfies Record<keyof typeof en, string>;
export const t = createTranslator({ en, fr, ja } satisfies Record<
  Language,
  Record<keyof typeof en, string>
>);
