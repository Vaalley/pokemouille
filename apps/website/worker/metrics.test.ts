import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { handleMetrics } from "./metrics.ts";

const origin = "https://example.test";
const vital = { name: "INP", value: 120 };
const download = { name: "data", resource: "learners", outcome: "http", value: 41 };

function post(body: string, extra: Record<string, string> = {}) {
  return handleMetrics(
    new Request(`${origin}/_metrics`, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...extra },
      body,
    }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("browser measurements", () => {
  it("logs only the bounded measurement, without request details", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const metrics = [
      vital,
      { name: "LCP", value: 120000 },
      { name: "CLS", value: 0.123 },
      download,
    ];
    for (const metric of metrics) {
      const body = JSON.stringify(metric);
      const response = await post(body, {
        "content-length": String(body.length),
        referer: `${origin}/en/pokemon/25/?q=private`,
        cookie: "secret=private",
      });
      expect(response.status).toBe(204);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
    expect(log.mock.calls).toEqual(
      metrics.map((metric) => [{ event: "client_metric", ...metric }]),
    );
  });

  it("ignores foreign, non-JSON, opted-out and non-POST requests", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const body = JSON.stringify(vital);
    await handleMetrics(new Request(`${origin}/_metrics`));
    await handleMetrics(new Request(`${origin}/_metrics`, { method: "POST", body }));
    await post(body, { origin: `${origin}.attacker.test` });
    await post(body, { origin: "null" });
    await post(body, { "sec-fetch-site": "cross-site" });
    await post(body, { "content-type": "text/plain" });
    await post(body, { dnt: "1" });
    await post(body, { "sec-gpc": "1" });
    expect(log).not.toHaveBeenCalled();
  });

  it("caps actual bytes even without Content-Length and rejects dishonest lengths", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const body = JSON.stringify(vital);
    await post(body.padEnd(129));
    await post(body, { "content-length": "1" });
    await post(body, { "content-length": "999999" });
    await post(body, { "content-length": "invalid" });
    expect(log).not.toHaveBeenCalled();
    await post(body.padEnd(128));
    expect(log).toHaveBeenCalledWith({ event: "client_metric", ...vital });
  });

  it("discards malformed JSON, unknown fields, identifiers and out-of-range values", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await post("{");
    await post('{"name":"LCP","value":1e999}');
    for (const payload of [
      null,
      [vital],
      { ...vital, id: "unique" },
      { ...vital, value: -1 },
      { ...vital, value: 120001 },
      { ...vital, value: "120" },
      { ...vital, value: 1.01 },
      { name: "CLS", value: 11 },
      { name: "CLS", value: 0.1234 },
      { ...download, url: "/learners/abc/123.json" },
      { ...download, resource: "species/25" },
      { ...download, outcome: "private error" },
      { name: "data", value: 1 },
    ]) {
      expect((await post(JSON.stringify(payload))).status).toBe(204);
    }
    expect(log).not.toHaveBeenCalled();
  });
});
