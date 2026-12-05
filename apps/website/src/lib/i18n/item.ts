import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  "meta.title": "{name} | Item | Pokémouille",
  "meta.description": "{name}: what the item does today, and its in-game descriptions by game.",
  "identity.kind": "Item",
  "identity.number": "Item ID",
  "effect.heading": "Current effects",
  "effect.short": "Short effect",
  "effect.full": "Full effect",
  "effect.missing": "No effect text available.",
  "flavor.heading": "In-game descriptions",
  "flavor.missing": "No description available for these games.",
  "flavor.empty": "Our data has no in-game descriptions for this item.",
  "flavor.games": "Games",
  "flavor.text": "Description",
  "flavor.count": "Game groups: {count}",
  "evolution.heading": "Used in evolutions",
  "evolution.empty": "No evolution requiring this item is recorded in our data.",
  "evolution.loading": "Loading the selected game…",
  "evolution.error": "Couldn’t resolve the selected game. Try reloading the page.",
  "evolution.context": "Game context for Pokémon links:",
} as const satisfies Record<string, string>;

type MessageKey = keyof typeof en;

const messages = {
  en,
  fr: {
    "meta.title": "{name} | Objet | Pokémouille",
    "meta.description":
      "{name} : l’effet actuel de l’objet et ses descriptions en jeu, classées par jeu.",
    "identity.kind": "Objet",
    "identity.number": "Identifiant de l’objet",
    "effect.heading": "Effets actuels",
    "effect.short": "Effet en bref",
    "effect.full": "Effet détaillé",
    "effect.missing": "Aucun texte d’effet en français ni en anglais.",
    "flavor.heading": "Descriptions en jeu",
    "flavor.missing": "Aucune description en français ni en anglais pour ces jeux.",
    "flavor.empty": "Nos données ne contiennent aucune description en jeu pour cet objet.",
    "flavor.games": "Jeux",
    "flavor.text": "Description",
    "flavor.count": "Groupes de jeux : {count}",
    "evolution.heading": "Utilisé pour des évolutions",
    "evolution.empty": "Nos données ne mentionnent aucune évolution nécessitant cet objet.",
    "evolution.loading": "Chargement du jeu sélectionné…",
    "evolution.error": "Impossible de déterminer le jeu sélectionné. Rechargez la page.",
    "evolution.context": "Jeu conservé dans les liens Pokémon :",
  },
  ja: {
    "meta.title": "{name} | 道具 | Pokémouille",
    "meta.description": "{name}の現在の効果と、ゲームごとのゲーム内説明。",
    "identity.kind": "道具",
    "identity.number": "道具ID",
    "effect.heading": "現在の効果",
    "effect.short": "効果の概要",
    "effect.full": "効果の詳細",
    "effect.missing": "日本語・英語の効果の説明はありません。",
    "flavor.heading": "ゲーム内説明",
    "flavor.missing": "このゲームには日本語・英語の説明文がありません。",
    "flavor.empty": "データには、この道具のゲーム内説明がありません。",
    "flavor.games": "ゲーム",
    "flavor.text": "説明",
    "flavor.count": "ゲームグループ数：{count}",
    "evolution.heading": "進化に使う道具",
    "evolution.empty": "この道具が必要な進化はデータに記録されていません。",
    "evolution.loading": "選択中のゲームを読み込み中…",
    "evolution.error": "選択中のゲームを確認できませんでした。ページを再読み込みしてください。",
    "evolution.context": "ポケモンへのリンクで引き継ぐゲーム：",
  },
} satisfies Record<Language, Record<MessageKey, string>>;

export const t = createTranslator<MessageKey>(messages);
