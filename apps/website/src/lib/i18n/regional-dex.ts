import { createTranslator, type Language } from "./core.ts";

const en = {
  selector: "Pokédex",
  national: "National Pokédex",
  regionalNumber: "Regional No.",
  recordedNumbers: "Regional Pokédex numbers — {game}",
  nationalNumber: "National No.",
  sortNumber: "Selected Pokédex number",
  list: "{dex} Pokémon",
  table: "{dex} with current base stats",
  invalid:
    "The Pokédex selected in this link ({dex}) is not mapped to the selected game. Choose one of this game’s Pokédexes or reset to National.",
  invalidOption: "{dex} — invalid for this game",
  unknownDex: "Pokédex ID {id}",
  reset: "Use National Pokédex",
  noMapped: "No regional Pokédex mapping is available for this game.",
  loading: "Waiting for the selected game’s Pokédex mapping…",
};
const fr = {
  selector: "Pokédex",
  national: "Pokédex National",
  regionalNumber: "Nº régional",
  recordedNumbers: "Numéros des Pokédex régionaux — {game}",
  nationalNumber: "Nº national",
  sortNumber: "Numéro du Pokédex sélectionné",
  list: "Pokémon du {dex}",
  table: "{dex} avec les stats de base actuelles",
  invalid:
    "Le Pokédex sélectionné dans ce lien ({dex}) n’est pas associé au jeu sélectionné. Choisissez un Pokédex de ce jeu ou revenez au National.",
  invalidOption: "{dex} — non associé à ce jeu",
  unknownDex: "Pokédex nº {id}",
  reset: "Utiliser le Pokédex National",
  noMapped: "Aucun Pokédex régional n’est associé à ce jeu dans les données.",
  loading: "En attente des Pokédex associés au jeu sélectionné…",
} satisfies Record<keyof typeof en, string>;
const ja = {
  selector: "図鑑",
  national: "全国図鑑",
  regionalNumber: "地方図鑑No.",
  recordedNumbers: "地方図鑑番号 — {game}",
  nationalNumber: "全国図鑑No.",
  sortNumber: "選択した図鑑の番号",
  list: "{dex}のポケモン",
  table: "現在の種族値つき{dex}",
  invalid:
    "リンクで選択された図鑑（{dex}）は、選択したゲームに対応付けられていません。このゲームの図鑑を選ぶか、全国図鑑に戻してください。",
  invalidOption: "{dex} — このゲームとの対応なし",
  unknownDex: "図鑑ID {id}",
  reset: "全国図鑑に戻す",
  noMapped: "このゲームに対応する地方図鑑の情報がありません。",
  loading: "選択したゲームの図鑑情報を待っています…",
} satisfies Record<keyof typeof en, string>;

export const t = createTranslator({ en, fr, ja } satisfies Record<
  Language,
  Record<keyof typeof en, string>
>);
