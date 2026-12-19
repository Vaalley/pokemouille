export const MAX_MS = 120_000;
export const MAX_CLS = 10;
export const RESOURCES = [
  "games",
  "species",
  "references",
  "evolution",
  "encounters",
  "ability",
  "index",
  "index-references",
  "move-previews",
  "learners",
] as const;
export const OUTCOMES = ["ok", "network", "not-found", "http", "invalid"] as const;

export type Resource = (typeof RESOURCES)[number];
export type Outcome = (typeof OUTCOMES)[number];
export type Metric =
  | { name: "LCP" | "INP" | "CLS"; value: number }
  | { name: "data"; value: number; resource: Resource; outcome: Outcome };
