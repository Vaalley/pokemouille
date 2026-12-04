import { createTranslator } from "./core.ts";
import type { Language } from "./core.ts";

const en = {
  level: "Level {level}",
  range: "{min}–{max}",
  calcHeading: "Estimates for {game}",
  captureChance: "Capture chance (Poké Ball, full HP, no status)",
  captureValue: "{percent}",
  captureApproximate: "≈ {percent}",
  captureRange: "{min} to {max}",
  captureNotComputed:
    "Not computed: this game uses a different capture system and may use different capture rates.",
  captureNotVerified:
    "Not computed: the capture formula hasn’t been verified for this game. The current source rate is shown above.",
  eggSteps: "Steps to hatch",
  eggStepsValue: "≈ {steps} steps ({cycles} cycles × {perCycle} steps)",
  eggCycles: "Egg cycles",
  eggCyclesOnly: "{cycles} (steps not calculated)",
  eggNoBreeding: "No Eggs in this game",
  eggNotRecorded: "Egg cycles not recorded",
};
const fr = {
  level: "Niveau {level}",
  range: "{min}–{max}",
  calcHeading: "Estimations pour {game}",
  captureChance: "Chance de capture (Poké Ball, PV max., sans altération de statut)",
  captureValue: "{percent}",
  captureApproximate: "≈ {percent}",
  captureRange: "de {min} à {max}",
  captureNotComputed:
    "Non calculée : ce jeu utilise un autre système de capture et peut utiliser d’autres taux de capture.",
  captureNotVerified:
    "Non calculée : la formule de capture n’a pas été vérifiée pour ce jeu. Le taux actuel de la source reste affiché ci-dessus.",
  eggSteps: "Pas avant l’éclosion",
  eggStepsValue: "≈ {steps} pas ({cycles} cycles × {perCycle} pas)",
  eggCycles: "Cycles d’éclosion",
  eggCyclesOnly: "{cycles} (pas non calculés)",
  eggNoBreeding: "Pas d’Œufs dans ce jeu",
  eggNotRecorded: "Cycles d’éclosion non renseignés",
} satisfies Record<keyof typeof en, string>;
const ja = {
  level: "レベル{level}",
  range: "{min}〜{max}",
  calcHeading: "{game}での推定値",
  captureChance: "捕獲確率（モンスターボール、HP満タン、状態異常なし）",
  captureValue: "{percent}",
  captureApproximate: "約{percent}",
  captureRange: "{min}〜{max}",
  captureNotComputed:
    "計算していません。このゲームは捕獲の仕組みが異なり、捕捉率も異なる場合があります。",
  captureNotVerified:
    "計算していません。このゲームの捕獲計算式を確認できていません。現在の捕捉率は上に表示しています。",
  eggSteps: "孵化までの歩数",
  eggStepsValue: "約{steps}歩（{cycles}サイクル × {perCycle}歩）",
  eggCycles: "孵化サイクル",
  eggCyclesOnly: "{cycles}（歩数は未計算）",
  eggNoBreeding: "このゲームにはタマゴがありません",
  eggNotRecorded: "孵化サイクルの記録なし",
} satisfies Record<keyof typeof en, string>;

export const t = createTranslator({ en, fr, ja } satisfies Record<
  Language,
  Record<keyof typeof en, string>
>);
