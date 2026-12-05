import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  "meta.title": "{name} | Ability | Pokémouille",
  "meta.description":
    "{name}: introduction, current effects, recorded mechanics history and in-game descriptions.",
  "identity.kind": "Ability",
  "identity.number": "Ability ID",
  generation: "Introduced in Generation {generation}",
  "effect.heading": "Current effects",
  "effect.short": "Short effect",
  "effect.full": "Full effect",
  "effect.missing": "No effect text available.",
  "history.heading": "Mechanics history",
  "history.before": "Before",
  "history.missing": "No prior effect text available for this recorded change.",
  "history.empty": "Our data has no recorded mechanics changes for this ability.",
  "flavor.heading": "In-game descriptions",
  "flavor.missing": "No description available for these games.",
  "flavor.empty": "Our data has no in-game descriptions for this ability.",
  "flavor.games": "Games",
  "flavor.text": "Description",
  "flavor.count": "Game groups: {count}",
} as const satisfies Record<string, string>;

type MessageKey = keyof typeof en;

const messages = {
  en,
  fr: {
    "meta.title": "{name} | Talent | Pokémouille",
    "meta.description":
      "{name} : apparition, effets actuels, historique des mécaniques répertorié et descriptions en jeu.",
    "identity.kind": "Talent",
    "identity.number": "Identifiant du talent",
    generation: "Introduit en génération {generation}",
    "effect.heading": "Effets actuels",
    "effect.short": "Effet en bref",
    "effect.full": "Effet détaillé",
    "effect.missing": "Aucun texte d’effet en français ni en anglais.",
    "history.heading": "Historique des mécaniques",
    "history.before": "Avant",
    "history.missing":
      "Aucun texte d’effet antérieur en français ni en anglais pour ce changement répertorié.",
    "history.empty": "Nos données ne répertorient aucun changement de mécanique pour ce talent.",
    "flavor.heading": "Descriptions en jeu",
    "flavor.missing": "Aucune description en français ni en anglais pour ces jeux.",
    "flavor.empty": "Nos données ne contiennent aucune description en jeu pour ce talent.",
    "flavor.games": "Jeux",
    "flavor.text": "Description",
    "flavor.count": "Groupes de jeux : {count}",
  },
  ja: {
    "meta.title": "{name} | 特性 | Pokémouille",
    "meta.description":
      "{name}の登場世代、現在の効果、記録されている仕様の変更履歴とゲーム内説明。",
    "identity.kind": "特性",
    "identity.number": "特性ID",
    generation: "第{generation}世代で登場",
    "effect.heading": "現在の効果",
    "effect.short": "効果の概要",
    "effect.full": "効果の詳細",
    "effect.missing": "日本語・英語の効果の説明はありません。",
    "history.heading": "仕様の変更履歴",
    "history.before": "次のゲームでの変更前：",
    "history.missing": "この変更について、日本語・英語の変更前の効果の説明はありません。",
    "history.empty": "データには、この特性の仕様変更の記録がありません。",
    "flavor.heading": "ゲーム内説明",
    "flavor.missing": "このゲームには日本語・英語の説明文がありません。",
    "flavor.empty": "データには、この特性のゲーム内説明がありません。",
    "flavor.games": "ゲーム",
    "flavor.text": "説明",
    "flavor.count": "ゲームグループ数：{count}",
  },
} satisfies Record<Language, Record<MessageKey, string>>;

export const t = createTranslator<MessageKey>(messages);
