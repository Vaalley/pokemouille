import { createTranslator } from "#lib/i18n/core.ts";

export const eggGroupCopy = createTranslator({
  en: {
    intro: "Browse Pokémon by their recorded egg groups.",
    emptyGroups: "No egg groups were recorded.",
    memberIntro:
      "Group membership is current. The selected game only changes the introduction labels.",
    nameFilter: "Name or Pokédex number",
    reset: "Reset filter",
    total: "{count} total",
    filtered: "{count} of {total} entries",
    noMembers: "No members were recorded for this group.",
    noMatches: "No members match. Try another name or Pokédex number, or reset the filter.",
    noScript: "Turn on JavaScript to compare member introductions with the selected game.",
  },
  fr: {
    intro: "Parcourez les Pokémon selon leurs groupes d’œufs répertoriés.",
    emptyGroups: "Aucun groupe d’œufs n’est répertorié.",
    memberIntro:
      "La liste présente les groupes actuels. Le jeu sélectionné modifie uniquement les indications sur l’introduction des Pokémon.",
    nameFilter: "Nom ou numéro du Pokédex",
    reset: "Réinitialiser le filtre",
    total: "{count} au total",
    filtered: "{count} entrées sur {total}",
    noMembers: "Aucun membre n’est répertorié pour ce groupe.",
    noMatches:
      "Aucun membre trouvé. Essayez un autre nom ou numéro du Pokédex, ou réinitialisez le filtre.",
    noScript: "Activez JavaScript pour comparer l’introduction des Pokémon au jeu sélectionné.",
  },
  ja: {
    intro: "記録されているタマゴグループごとにポケモンを探せます。",
    emptyGroups: "記録されているタマゴグループはありません。",
    memberIntro:
      "現在のタマゴグループに基づく一覧です。選択したゲームによって変わるのは、登場時期の表示だけです。",
    nameFilter: "名前または図鑑番号",
    reset: "絞り込みを解除",
    total: "全{count}件",
    filtered: "全{total}件中{count}件",
    noMembers: "このタマゴグループに属するポケモンの記録はありません。",
    noMatches:
      "一致するポケモンがいません。別の名前や図鑑番号を試すか、絞り込みを解除してください。",
    noScript: "選択したゲームでの登場時期を確認するには、JavaScriptを有効にしてください。",
  },
});
