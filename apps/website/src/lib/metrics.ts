import { MAX_CLS, MAX_MS, type Metric, type Outcome, type Resource } from "../../metrics.ts";
import { SITE_ORIGIN } from "./site.ts";

// One decision per document, shared by vitals and downloads. No persistent identifier.
function sample(): boolean {
  if (!import.meta.env.PROD || typeof window === "undefined") return false;
  const { location, navigator } = window;
  if (
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl)
  ) {
    return false;
  }
  // Production builds on loopback always report to the local preview, never the live site.
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return true;
  return location.origin === SITE_ORIGIN && Math.random() < 0.1;
}

const sampled = sample();
const milliseconds = (value: number) => Math.min(MAX_MS, Math.round(value));

function post(metric: Metric) {
  // Unlike sendBeacon, fetch lets us omit cookies and the referring page (including its query).
  void fetch("/_metrics", {
    method: "POST",
    mode: "same-origin",
    credentials: "omit",
    // Empty referrer suppresses Referer. The no-referrer policy would also null the POST Origin.
    referrer: "",
    referrerPolicy: "same-origin",
    redirect: "error",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metric),
  }).catch(() => {
    // Best effort, including when a page closes or the browser is offline.
  });
}

export function beginDownload(resource: Resource, url: string) {
  if (!sampled || new URL(url, window.location.href).origin !== window.location.origin) return;
  const start = performance.now();
  return (outcome: Outcome) => {
    post({ name: "data", resource, outcome, value: milliseconds(performance.now() - start) });
  };
}

async function observeVitals() {
  // Only sampled browsers need this chunk. Static imports would put it on the critical path;
  // the observers can read buffered entries after load instead.
  const vitals = await import("web-vitals").catch(() => undefined);
  if (!vitals) return;
  vitals.onLCP(({ value }) => post({ name: "LCP", value: milliseconds(value) }));
  vitals.onINP(({ value }) => post({ name: "INP", value: milliseconds(value) }));
  vitals.onCLS(({ value }) =>
    post({ name: "CLS", value: Math.min(MAX_CLS, Math.round(value * 1000) / 1000) }),
  );
}

export function startWebVitals() {
  if (!sampled) return;
  if (document.readyState === "complete") void observeVitals();
  else window.addEventListener("load", () => void observeVitals(), { once: true });
}
