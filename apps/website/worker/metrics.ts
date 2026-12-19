import { MAX_CLS, MAX_MS, OUTCOMES, RESOURCES, type Metric } from "../metrics.ts";
import { readReport, reportResponse } from "./report.ts";

function member<T extends string>(choices: readonly T[], value: unknown): value is T {
  return choices.some((choice) => choice === value);
}

function measurement(input: unknown): Metric | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const { name, value, resource, outcome } = input as Record<string, unknown>;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return;
  const fields = Object.keys(input).length;
  if (name === "CLS") {
    if (fields === 2 && value <= MAX_CLS && Number(value.toFixed(3)) === value) {
      return { name, value };
    }
    return;
  }
  if (!Number.isInteger(value) || value > MAX_MS) return;
  if (fields === 2 && (name === "LCP" || name === "INP")) return { name, value };
  if (fields === 4 && name === "data" && member(RESOURCES, resource) && member(OUTCOMES, outcome)) {
    return { name, value, resource, outcome };
  }
}

export async function handleMetrics(request: Request): Promise<Response> {
  const metric = measurement(await readReport(request, new URL(request.url).origin, "metric"));
  if (metric) console.log({ event: "client_metric", ...metric });
  return reportResponse();
}
