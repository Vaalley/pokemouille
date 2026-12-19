import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import worker from "./index.ts";
import redirect from "./redirect.ts";

const REVISION = "a".repeat(64);
const LEARNER = `learners/${REVISION}/85.json`;
const BREEDING = `breeding/${REVISION}/1.json`;
const IMMUTABLE = "public, max-age=31536000, immutable";

function object(key: string, body = '{"moveId":85}'): R2ObjectBody {
  const response = new Response(body);
  if (!response.body) throw new Error("Fixture body is missing");
  return {
    key,
    version: "1",
    size: body.length,
    etag: "learner-etag",
    httpEtag: '"learner-etag"',
    uploaded: new Date(0),
    storageClass: "Standard",
    checksums: { toJSON: () => ({}) },
    body: response.body,
    get bodyUsed() {
      return response.bodyUsed;
    },
    arrayBuffer: () => response.arrayBuffer(),
    bytes: async () => new Uint8Array(await response.arrayBuffer()),
    text: () => response.text(),
    json: () => response.json(),
    blob: () => response.blob(),
    writeHttpMetadata: (headers) => headers.set("content-type", "application/json"),
  };
}

function host(key = LEARNER, body = '{"moveId":85}') {
  const get = vi.fn<R2Bucket["get"]>().mockResolvedValue(object(key, body));
  const assets = vi
    .fn<Fetcher["fetch"]>()
    .mockResolvedValue(new Response("static", { status: 404 }));
  const match = vi
    .fn<(request: Request) => Promise<Response | undefined>>()
    .mockResolvedValue(undefined);
  const put = vi.fn<(request: Request, response: Response) => Promise<void>>().mockResolvedValue();
  const pending: Promise<unknown>[] = [];
  const waitUntil = vi.fn((promise: Promise<unknown>) => {
    pending.push(promise);
  });
  vi.stubGlobal("caches", { default: { match, put } });
  return {
    get,
    assets,
    match,
    put,
    waitUntil,
    pending,
    fetch: (path: string, init?: RequestInit) =>
      worker.fetch(
        new Request(`https://example.test/${path}`, init),
        { DATA: { get }, ASSETS: { fetch: assets } },
        { waitUntil },
      ),
  };
}

afterEach(() => vi.unstubAllGlobals());

it("redirects a legacy request without rewriting the encoded path or query", async () => {
  const request = new Request(
    "https://pokemouille.vaaleyou.workers.dev//fr/pokemon/%2F/?q=a+b&q=%2B",
    { method: "POST" },
  );
  const response = redirect.fetch(request);

  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(
    "https://pokemouille.app//fr/pokemon/%2F/?q=a+b&q=%2B",
  );
});

describe("CSP reports", () => {
  const origin = "https://example.test";
  const report = {
    "document-uri": `${origin}/en/pokemon/25/?q=private`,
    "blocked-uri": "https://third-party.test/private",
    "effective-directive": "script-src-elem",
    "source-file": `${origin}/private.js`,
    "script-sample": "private",
    disposition: "report",
  };
  const body = JSON.stringify({ "csp-report": report });

  function post(payload: string, headers: Record<string, string>) {
    return host().fetch("_csp-report", {
      method: "POST",
      headers: { "content-type": "application/csp-report", ...headers },
      body: payload,
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("counts only directive and source category, including browser reports without Origin", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await post(body, {
      "sec-fetch-site": "same-origin",
      referer: report["document-uri"],
      cookie: "secret=private",
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    await post(JSON.stringify({ "csp-report": { ...report, "blocked-uri": "inline" } }), {
      origin,
    });
    expect(log.mock.calls).toEqual([
      [{ event: "csp_violation", directive: "script-src-elem", category: "cross-origin" }],
      [{ event: "csp_violation", directive: "script-src-elem", category: "inline" }],
    ]);
  });

  it("drops opted-out, foreign and non-report requests", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect((await host().fetch("_csp-report")).status).toBe(204);
    await post(body, {});
    await post(body, { origin: "null", "sec-fetch-site": "same-origin" });
    await post(body, { origin: `${origin}.attacker.test`, "sec-fetch-site": "same-origin" });
    await post(body, { origin, "sec-fetch-site": "cross-site" });
    await post(body, { origin, "content-type": "text/plain" });
    await post(body, { origin, dnt: "1" });
    await post(body, { origin, "sec-gpc": "1" });
    expect(log).not.toHaveBeenCalled();
  });

  it("never logs malformed reports, untrusted directives or oversized bodies", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await post("{private", { origin });
    await post(body.padEnd(8193), { origin });
    await post(body, { origin, "content-length": "1" });
    for (const fields of [
      null,
      [report],
      { ...report, "document-uri": `${origin}.attacker.test/private` },
      { ...report, "document-uri": "private" },
      { ...report, "effective-directive": "script-src-elem private" },
      { ...report, "effective-directive": "__proto__" },
      { ...report, "blocked-uri": "private" },
      { ...report, "blocked-uri": ["inline"] },
      { ...report, disposition: "enforce" },
    ]) {
      const response = await post(JSON.stringify({ "csp-report": fields }), { origin });
      expect(response.status).toBe(204);
    }
    expect(log).not.toHaveBeenCalled();
  });
});

it.each(["references.json", "rollback-files.json"])(
  "keeps build inputs private: %s",
  async (file) => {
    const server = host();
    expect((await server.fetch(`data/revisions/${REVISION}/${file}`)).status).toBe(404);
    expect(server.get).not.toHaveBeenCalled();
  },
);

it.each(["pokemon/25.json", "search/references.json"])(
  "only retained pre-split clients can read %s",
  async (file) => {
    const key = `data/revisions/${REVISION}/${file}`;
    const server = host(key);
    server.get.mockResolvedValueOnce(null);
    expect((await server.fetch(key)).status).toBe(404);
    server.get.mockResolvedValueOnce(
      object("inventory", JSON.stringify({ schemaVersion: 4, datasetRevision: REVISION })),
    );
    expect((await server.fetch(key)).status).toBe(404);
    server.get.mockResolvedValueOnce(
      object("inventory", JSON.stringify({ schemaVersion: 3, datasetRevision: REVISION })),
    );
    const response = await server.fetch(key);
    expect(await response.text()).toBe('{"moveId":85}');
    expect(server.put).toHaveBeenCalledOnce();
  },
);

it("serves a current immutable file from static assets without reading R2", async () => {
  const { get, assets, waitUntil } = host();
  const request = new Request("https://pokemouille.app/_app/immutable/entry/start.js");
  const staticAsset = new Response("current");
  assets.mockResolvedValueOnce(staticAsset);

  await expect(
    worker.fetch(request, { DATA: { get }, ASSETS: { fetch: assets } }, { waitUntil }),
  ).resolves.toBe(staticAsset);
  expect(assets).toHaveBeenCalledWith(request);
  expect(get).not.toHaveBeenCalled();
});

describe.each([
  { key: LEARNER, prefix: "learners", body: '{"moveId":85}', payload: { moveId: 85 } },
  { key: BREEDING, prefix: "breeding", body: '{"speciesId":1}', payload: { speciesId: 1 } },
  {
    key: `move-previews/${REVISION}/ja/25.json`,
    prefix: "move-previews",
    body: '{"85":"かみなり"}',
    payload: { 85: "かみなり" },
  },
])("retained $prefix assets", ({ key, prefix, body, payload }) => {
  it("serves an old revision from R2 when the new deployment has no static match", async () => {
    const server = host(key, body);
    const response = await server.fetch(key);
    await Promise.all(server.pending);
    expect(server.assets).toHaveBeenCalledOnce();
    expect(server.get).toHaveBeenCalledWith(key, { onlyIf: expect.any(Headers) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("etag")).toBe('"learner-etag"');
    expect(await response.json()).toEqual(payload);
    expect(server.put).toHaveBeenCalledOnce();
    expect(server.waitUntil).toHaveBeenCalledOnce();
  });

  it("reuses cached derived responses without an R2 read", async () => {
    const server = host();
    const cached = new Response("cached", { headers: { "cache-control": IMMUTABLE } });
    server.match.mockResolvedValue(cached);
    const response = await server.fetch(key);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(await response.text()).toBe("cached");
    expect(server.get).not.toHaveBeenCalled();
    expect(server.put).not.toHaveBeenCalled();
  });

  it("answers HEAD without a body or an edge cache write", async () => {
    const server = host();
    const response = await server.fetch(key, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(server.match).not.toHaveBeenCalled();
    expect(server.put).not.toHaveBeenCalled();
  });

  it("does not cache a missing retained projection", async () => {
    const server = host();
    server.get.mockResolvedValue(null);
    const response = await server.fetch(key);
    expect(response.status).toBe(404);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(server.put).not.toHaveBeenCalled();
  });

  it("leaves the manifest mutable and earlier app chunks immutable", async () => {
    const server = host();
    const manifest = await server.fetch("data/manifest.json");
    expect(manifest.headers.get("cache-control")).toBe("no-cache");
    expect(manifest.headers.get("x-content-type-options")).toBe("nosniff");
    expect(server.match).not.toHaveBeenCalled();
    expect(server.put).not.toHaveBeenCalled();
    const chunk = await server.fetch("_app/immutable/chunks/old.js");
    expect(chunk.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(chunk.headers.get("x-content-type-options")).toBe("nosniff");
    expect(server.get).toHaveBeenLastCalledWith("_app/immutable/chunks/old.js", {
      onlyIf: expect.any(Headers),
    });
    await Promise.all(server.pending);
  });

  it.each([
    `${prefix}/${"a".repeat(63)}/85.json`,
    `${prefix}/${"g".repeat(64)}/85.json`,
    `${prefix}/${"A".repeat(64)}/85.json`,
    `${prefix}/${REVISION}/0.json`,
    `${prefix}/${REVISION}/085.json`,
    `${prefix}/${REVISION}/-1.json`,
    `${prefix}/${REVISION}/1.5.json`,
    `${prefix}/${REVISION}/85.json/extra`,
    `${prefix}/${REVISION}/85.js`,
    `${prefix}/${REVISION}/%2e%2e%2fstate.json`,
    `${prefix}/${REVISION}/%5c85.json`,
    `${prefix}/${REVISION}/%252e%252e%252fstate.json`,
    "state/state.tar.gz",
    `state/releases/${REVISION}/ready.json`,
    `move-previews/${REVISION}/de/25.json`,
    `move-previews/${REVISION}/fr/0.json`,
  ])("does not expose invalid or private R2 paths: %s", async (path) => {
    const server = host();
    expect((await server.fetch(path)).status).toBe(404);
    expect(server.get).not.toHaveBeenCalled();
    expect(server.match).not.toHaveBeenCalled();
    expect(server.assets).toHaveBeenCalledOnce();
  });

  it("rejects malformed percent escapes without throwing", async () => {
    const server = host();
    expect((await server.fetch(`${prefix}/${REVISION}/%ZZ.json`)).status).toBe(404);
    expect(server.get).not.toHaveBeenCalled();
  });

  it("never handles writes to retained assets", async () => {
    const server = host();
    await server.fetch(key, { method: "POST" });
    expect(server.get).not.toHaveBeenCalled();
    expect(server.assets).toHaveBeenCalledOnce();
  });
});

it.each(["GET", "HEAD"])("redirects %s / permanently to the English home", async (method) => {
  const server = host();
  const response = await server.fetch("", { method });

  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe("/en/");
  expect(await response.text()).toBe("");
  expect(server.assets).not.toHaveBeenCalled();
  expect(server.get).not.toHaveBeenCalled();
});

it("preserves the root query string through the redirect", async () => {
  const response = await host().fetch("?q=a+b&q=%2B");

  expect(response.headers.get("location")).toBe("/en/?q=a+b&q=%2B");
});

it.each(["en/", "fr/", "ja/"])(
  "serves the localized home at /%s without redirecting",
  async (path) => {
    const server = host();
    const page = new Response("localized home");
    server.assets.mockResolvedValueOnce(page);

    await expect(server.fetch(path)).resolves.toBe(page);
  },
);

it("does not redirect a POST to the root", async () => {
  const server = host();
  const result = new Response(null, { status: 405 });
  server.assets.mockResolvedValueOnce(result);

  await expect(server.fetch("", { method: "POST" })).resolves.toBe(result);
});
