import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  "move.heading": "Pokémon that learn this move",
  "ability.heading": "Pokémon with this ability",
  game: "Selected game:",
  count: "{count} matching Pokémon varieties",
  scrollHint:
    "All matching varieties are listed. Scroll within the list to browse them; use the arrow keys when the list has focus.",
  loading: "Loading the selected game and related Pokémon…",
  error:
    "Couldn’t load the game data, so related Pokémon can’t be shown. Reload the page to try again.",
  "move.empty": "No matching learnsets recorded for this version group.",
  "ability.empty":
    "No Pokémon have this ability recorded for this generation, counting forms introduced by then.",
  noSource: "Our data doesn’t link any Pokémon to this entry.",
  beforeAbilities: "Abilities didn’t exist in Generations I and II.",
  sourceGap:
    "{count} possible matches are omitted because their forms’ introduction dates are unknown.",
  number: "National Pokédex No. {id}",
  form: "Form:",
  ordinary: "Ordinary ability",
  hidden: "Hidden ability",
  level: "level {level}",
  levelUp: "Level-up",
  missingMethod: "Learning method {id} (name not recorded)",
};

const fr = {
  "move.heading": "Pokémon apprenant cette capacité",
  "ability.heading": "Pokémon possédant ce talent",
  game: "Jeu sélectionné :",
  count: "{count} variétés de Pokémon correspondantes",
  scrollHint:
    "Toutes les variétés correspondantes sont listées. Faites défiler la liste pour les parcourir ; utilisez les flèches lorsque la liste a le focus.",
  loading: "Chargement du jeu sélectionné et des Pokémon associés…",
  error:
    "Impossible de charger les données des jeux : les Pokémon associés ne peuvent pas être affichés. Rechargez la page pour réessayer.",
  "move.empty": "Aucun apprentissage correspondant n’est enregistré pour ce groupe de versions.",
  "ability.empty":
    "Aucun Pokémon n’a ce talent dans nos données pour cette génération, en comptant les formes apparues jusque-là.",
  noSource: "Nos données ne relient aucun Pokémon à cette entrée.",
  beforeAbilities: "Les talents n’existaient pas dans les générations I et II.",
  sourceGap:
    "{count} correspondances possibles ne sont pas affichées, car la date d’apparition de ces formes est inconnue.",
  number: "Pokédex National nº {id}",
  form: "Forme :",
  ordinary: "Talent ordinaire",
  hidden: "Talent caché",
  level: "niveau {level}",
  levelUp: "Montée de niveau",
  missingMethod: "Méthode d’apprentissage {id} (nom non renseigné)",
} satisfies Record<keyof typeof en, string>;

const ja = {
  "move.heading": "このわざを覚えるポケモン",
  "ability.heading": "このとくせいを持つポケモン",
  game: "選択したゲーム：",
  count: "該当するポケモン：{count}種類",
  scrollHint:
    "該当するすべての種類を表示しています。リスト内をスクロールして確認できます。リストにフォーカスを合わせると、矢印キーでも移動できます。",
  loading: "選択したゲームと関連するポケモンを読み込み中…",
  error:
    "ゲームデータを読み込めなかったため、関連するポケモンを表示できません。ページを再読み込みしてください。",
  "move.empty": "このバージョングループには該当する習得データがありません。",
  "ability.empty":
    "この世代（その時点までに登場したフォルムを含む）で、このとくせいを持つポケモンの記録はありません。",
  noSource: "データには、この項目に関連するポケモンがありません。",
  beforeAbilities: "第1・第2世代には、とくせいは存在しませんでした。",
  sourceGap: "フォルムの登場時期が不明なため、候補のうち{count}種類を表示していません。",
  number: "全国図鑑番号 {id}",
  form: "フォルム：",
  ordinary: "通常のとくせい",
  hidden: "隠れ特性",
  level: "レベル{level}",
  levelUp: "レベルアップ",
  missingMethod: "習得方法 {id}（名称の記録なし）",
} satisfies Record<keyof typeof en, string>;

export const t = createTranslator({ en, fr, ja } satisfies Record<
  Language,
  Record<keyof typeof en, string>
>);
