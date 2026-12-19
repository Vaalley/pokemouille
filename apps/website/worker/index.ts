// Localized pages bypass this Worker. R2 retains earlier chunks and revision-pinned JSON.
import { isBrowserAsset } from "../browser-assets.ts";
import { isDerivedDataKey } from "../derived-assets.ts";
import { DEFAULT_LANGUAGE } from "../src/lib/i18n/core.ts";
import { handleCspReport } from "./csp.ts";
import { handleMetrics } from "./metrics.ts";

interface Env {
  ASSETS: Pick<Fetcher, "fetch">;
  DATA: Pick<R2Bucket, "get">;
}

const IMMUTABLE = "public, max-age=31536000, immutable";
const EARLIER_CLIENT =
  /^data\/revisions\/([a-f0-9]{64})\/(?:pokemon\/[1-9]\d*|search\/references)\.json$/;

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "X-Content-Type-Options": "nosniff" },
  });
}

function withNosniff(response: Response) {
  // Responses cached before the rollout have immutable headers and may live for a year.
  if (response.headers.get("X-Content-Type-Options") === "nosniff") return response;
  const updated = new Response(response.body, response);
  updated.headers.set("X-Content-Type-Options", "nosniff");
  return updated;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: Pick<ExecutionContext, "waitUntil">,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/_metrics") return handleMetrics(request);
    if (url.pathname === "/_csp-report") return handleCspReport(request, url.origin);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return env.ASSETS.fetch(request);
    }
    // Serve one permanent HTTP redirect for the default home instead of the prerendered shell.
    if (url.pathname === "/") {
      return new Response(null, {
        status: 308,
        headers: { location: `/${DEFAULT_LANGUAGE}/${url.search}` },
      });
    }
    let key: string;
    try {
      key = decodeURIComponent(url.pathname.slice(1));
    } catch {
      return notFound();
    }
    // The dataset is never uploaded as static assets. Other public files take the
    // static path first, with R2 used only for retained chunks or projections.
    let earlierRevision: string | undefined;
    if (key.startsWith("data/")) {
      if (key !== "data/manifest.json" && !isBrowserAsset(key.slice(5))) {
        earlierRevision = EARLIER_CLIENT.exec(key)?.[1];
        if (!earlierRevision) return notFound();
      }
    } else {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404 || (!key.startsWith("_app/immutable/") && !isDerivedDataKey(key))) {
        return asset;
      }
      await asset.body?.cancel();
    }

    // The root manifest is mutable: always revalidate. Everything else is content-addressed.
    const immutable = key !== "data/manifest.json";
    const cache = caches.default;
    const start = Date.now();
    const cacheable = immutable && request.method === "GET";
    const report = (result: "hit" | "miss" | "bypass", status: number) => {
      console.log({
        event: "asset_delivery",
        asset: key.startsWith("data/revisions/")
          ? key.split("/")[3]!.split(".")[0]
          : key.split("/")[0],
        cache: result,
        status,
        durationMs: Date.now() - start,
      });
    };
    if (cacheable) {
      const cached = await cache.match(request);
      if (cached) {
        report("hit", cached.status);
        return withNosniff(cached);
      }
    }

    // Older tabs used whole species and multilingual search files. Only an archived
    // pre-split publication can authorize those paths, never a private build archive.
    if (earlierRevision) {
      const inventory = await env.DATA.get(`data/revisions/${earlierRevision}/rollback-files.json`);
      const previous = await inventory?.json<{ schemaVersion: number; datasetRevision: string }>();
      if (previous?.datasetRevision !== earlierRevision || previous.schemaVersion !== 3) {
        return notFound();
      }
    }
    const object = await env.DATA.get(key, { onlyIf: request.headers });
    report(cacheable ? "miss" : "bypass", !object ? 404 : "body" in object ? 200 : 304);
    if (object === null) return notFound();
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("cache-control", immutable ? IMMUTABLE : "no-cache");
    if (!("body" in object)) return new Response(null, { status: 304, headers });

    const response = new Response(request.method === "HEAD" ? null : object.body, { headers });
    if (cacheable) ctx.waitUntil(cache.put(request, response.clone()));
    return response;
  },
} satisfies ExportedHandler<Env>;
