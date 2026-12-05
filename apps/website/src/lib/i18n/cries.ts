import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  heading: "Cry",
  latest: "Current",
  legacy: "Legacy",
  missing: "No cry audio is recorded for this Pokémon variety.",
  play: "Play",
  pause: "Pause",
  loading: "Loading cry…",
  seek: "Seek within cry",
  position: "{elapsed} of {duration} seconds",
  error:
    "The cry could not be played. The audio may be unreachable or unsupported by your browser.",
  retry: "Retry",
  open: "Open audio file",
} as const;

type MessageKey = keyof typeof en;
const messages = {
  en,
  fr: {
    heading: "Cri",
    latest: "Actuel",
    legacy: "Ancien",
    missing: "Aucun fichier audio de cri n’est renseigné pour cette variété de Pokémon.",
    play: "Écouter",
    pause: "Pause",
    loading: "Chargement du cri…",
    seek: "Se déplacer dans le cri",
    position: "{elapsed} sur {duration} secondes",
    error:
      "Le cri n’a pas pu être lu. Le fichier audio est peut-être inaccessible ou non pris en charge par votre navigateur.",
    retry: "Réessayer",
    open: "Ouvrir le fichier audio",
  },
  ja: {
    heading: "鳴き声",
    latest: "現行",
    legacy: "旧版",
    missing: "このポケモンの種類には鳴き声の音声データが記録されていません。",
    play: "再生",
    pause: "一時停止",
    loading: "鳴き声を読み込み中…",
    seek: "鳴き声の再生位置",
    position: "{duration}秒中{elapsed}秒",
    error:
      "鳴き声を再生できませんでした。音声に接続できないか、ブラウザーが形式に対応していない可能性があります。",
    retry: "再試行",
    open: "音声ファイルを開く",
  },
} satisfies Record<Language, Record<MessageKey, string>>;

export const t = createTranslator<MessageKey>(messages);
