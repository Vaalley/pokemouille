import { readReport, reportResponse } from "./report.ts";

// Resource violations may name the effective directive rather than the fallback
// in the policy (e.g. script-src-elem for script-src).
const DIRECTIVES: Record<string, true> = {
  "base-uri": true,
  "connect-src": true,
  "default-src": true,
  "font-src": true,
  "form-action": true,
  "frame-ancestors": true,
  "frame-src": true,
  "img-src": true,
  "manifest-src": true,
  "media-src": true,
  "object-src": true,
  "script-src": true,
  "script-src-attr": true,
  "script-src-elem": true,
  "style-src": true,
  "style-src-attr": true,
  "style-src-elem": true,
  "worker-src": true,
};

function violation(input: unknown, origin: string) {
  if (!input || typeof input !== "object" || !("csp-report" in input)) return;
  const report = input["csp-report"];
  if (!report || typeof report !== "object" || Array.isArray(report)) return;
  const fields = report as Record<string, unknown>;
  const document = fields["document-uri"];
  const blocked = fields["blocked-uri"];
  const directive = fields["effective-directive"] ?? fields["violated-directive"];
  if (
    typeof document !== "string" ||
    typeof blocked !== "string" ||
    typeof directive !== "string" ||
    DIRECTIVES[directive] !== true ||
    (fields.disposition !== undefined && fields.disposition !== "report")
  ) {
    return;
  }
  try {
    if (new URL(document).origin !== origin) return;
    if (blocked === "inline" || blocked === "eval" || blocked === "wasm-eval") {
      return { directive, category: blocked };
    }
    if (blocked === "data" || blocked === "blob") return { directive, category: blocked };
    const source = new URL(blocked);
    if (source.protocol === "data:") return { directive, category: "data" };
    if (source.protocol === "blob:") return { directive, category: "blob" };
    if (source.protocol !== "https:" && source.protocol !== "http:") return;
    return { directive, category: source.origin === origin ? "same-origin" : "cross-origin" };
  } catch {
    // URL exceptions may contain the original input.
    return;
  }
}

export async function handleCspReport(request: Request, origin: string): Promise<Response> {
  const summary = violation(await readReport(request, origin, "csp"), origin);
  if (summary) console.log({ event: "csp_violation", ...summary });
  return reportResponse();
}
