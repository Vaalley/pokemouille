import { createTranslator, type Language } from "./core.ts";

const en = {
  "item.heading": "Machine-taught move",
  "move.heading": "Machines teaching this move",
  game: "Selected game:",
  loading: "Loading the selected game…",
  error: "Couldn’t resolve the selected game. Try reloading the page.",
  nojs: "Enable JavaScript to resolve your selected game and show its machine mappings.",
  empty: "No machine mapping is recorded for this selection in our data.",
  machine: "Machine",
  teaches: "Teaches",
  learners: "Compatible Pokémon",
  noLearners:
    "No confirmed Pokémon with a machine learnset for this move and these exact games is recorded in our data.",
  sourceGap:
    "{count} Pokémon with machine learnsets for these games are omitted because their introduction dates are unknown.",
} as const;

type MessageKey = keyof typeof en;
const messages = {
  en,
  fr: {
    "item.heading": "Capacité enseignée par la machine",
    "move.heading": "Machines enseignant cette capacité",
    game: "Jeu sélectionné :",
    loading: "Chargement du jeu sélectionné…",
    error: "Impossible de déterminer le jeu sélectionné. Rechargez la page.",
    nojs: "Activez JavaScript pour déterminer le jeu sélectionné et afficher ses correspondances de machines.",
    empty: "Nos données ne contiennent aucune correspondance de machine pour cette sélection.",
    machine: "Machine",
    teaches: "Enseigne",
    learners: "Pokémon compatibles",
    noLearners:
      "Nos données ne confirment aucun Pokémon apprenant cette capacité par machine dans ces jeux exacts.",
    sourceGap:
      "{count} Pokémon pouvant apprendre cette capacité par machine dans ces jeux ne sont pas affichés, car leur date d’apparition est inconnue.",
  },
  ja: {
    "item.heading": "マシンで覚える技",
    "move.heading": "この技を教えるマシン",
    game: "選択中のゲーム：",
    loading: "選択中のゲームを読み込み中…",
    error: "選択中のゲームを確認できませんでした。ページを再読み込みしてください。",
    nojs: "選択中のゲームとマシンの対応を表示するには、JavaScriptを有効にしてください。",
    empty: "この選択に対応するマシンの記録はデータにありません。",
    machine: "マシン",
    teaches: "覚えられる技：",
    learners: "対応するポケモン",
    noLearners:
      "このゲームで、この技をマシンで覚えることが確認されたポケモンの記録はデータにありません。",
    sourceGap:
      "このゲームでのマシン習得記録があるうち、登場時期が不明なポケモン{count}匹は表示していません。",
  },
} satisfies Record<Language, Record<MessageKey, string>>;

export const t = createTranslator<MessageKey>(messages);
