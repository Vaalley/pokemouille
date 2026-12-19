import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { SITE_ORIGIN } from "./site.ts";

const vitalsLoaded = vi.hoisted(() => vi.fn());
vi.mock("web-vitals", () => {
  vitalsLoaded();
  const simulate = (value: number) => (report: (metric: unknown) => void) =>
    report({ value, id: "private", entries: [{ url: "sensitive" }] });
  return { onLCP: simulate(2400.3), onCLS: simulate(0.12345), onINP: simulate(160.9) };
});

// Reload the module to simulate a new document and its one sampling decision.
async function browser(origin: string, navigator = {}, prod = true) {
  vi.resetModules();
  vi.stubEnv("PROD", prod);
  const target = Object.assign(new EventTarget(), {
    navigator,
    location: new URL(`${origin}/en/?q=private`),
  });
  vi.spyOn(target, "addEventListener");
  vi.stubGlobal("window", target);
  vi.stubGlobal("document", { readyState: "loading" });
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  const metrics = await import("./metrics.ts");
  return { ...metrics, send };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("document sampling", () => {
  it("keeps vitals off the critical path and posts only rounded values to the local preview", async () => {
    const { startWebVitals, send } = await browser("http://localhost:4173");
    startWebVitals();
    expect(vitalsLoaded).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(send.mock.calls.map(([, options]) => JSON.parse(options?.body as string))).toEqual([
      { name: "LCP", value: 2400 },
      { name: "INP", value: 161 },
      { name: "CLS", value: 0.123 },
    ]);
    for (const [url, options] of send.mock.calls) {
      expect(url).toBe("/_metrics");
      expect(options).toMatchObject({
        method: "POST",
        mode: "same-origin",
        credentials: "omit",
        referrer: "",
        redirect: "error",
        keepalive: true,
      });
    }
  });

  it("disables reports and observers for opt-outs, development, and unrelated hosts", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    for (const [origin, navigator, prod] of [
      [SITE_ORIGIN, { doNotTrack: "1" }, true],
      [SITE_ORIGIN, { globalPrivacyControl: true }, true],
      ["http://127.0.0.1:5173", {}, false],
      ["https://preview.example", {}, true],
    ] as const) {
      const { beginDownload, startWebVitals } = await browser(origin, navigator, prod);
      startWebVitals();
      expect(window.addEventListener).not.toHaveBeenCalled();
      expect(beginDownload("games", "/data/games.json")).toBeUndefined();
    }
  });

  it("samples once per document and never measures external downloads", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.9);
    const first = await browser(SITE_ORIGIN);
    random.mockReturnValue(0);
    expect(first.beginDownload("games", "/games.json")).toBeUndefined();
    const second = await browser(SITE_ORIGIN);
    random.mockReturnValue(0.9);
    expect(second.beginDownload("games", "https://external.test/games.json")).toBeUndefined();
    second.beginDownload("games", "/games.json")?.("ok");
    expect(second.send).toHaveBeenCalledOnce();
  });
});
