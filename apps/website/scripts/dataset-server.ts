import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Plugin, ViteDevServer } from "vite";
import type { DatasetManifest } from "../../../packages/pokemon-data/src/types.ts";
import { isBrowserAsset, publicManifest } from "../browser-assets.ts";
import { handleMetrics } from "../worker/metrics.ts";

// lstat rejects links in directory components as well as links to private JSON files.
async function datasetFile(root: string, key: string) {
  let path = root;
  for (const part of key.split("/")) {
    if (!(await lstat(path)).isDirectory()) return;
    path = join(path, part);
  }
  const stat = await lstat(path);
  if (stat.isFile()) return { path, size: stat.size };
}

async function readPublicManifest(path: string) {
  const manifest = JSON.parse(await readFile(path, "utf8")) as DatasetManifest;
  return JSON.stringify(publicManifest(manifest));
}

export function datasetServer(dataDir: string): Plugin {
  const root = resolve(dataDir);
  function configure({ middlewares, config }: Pick<ViteDevServer, "middlewares" | "config">) {
    middlewares.use(async (req, res, next) => {
      // Match the raw request target: URL normalization must not turn traversal into a valid key.
      const url = req.url ?? "";
      // Production previews exercise the same validation and local logs as the Worker.
      if (url === "/_metrics" && req.method === "POST") {
        const headers = new Headers();
        for (const [name, value] of Object.entries(req.headers)) {
          if (typeof value === "string") headers.set(name, value);
        }
        const body = Readable.toWeb(req) as ReadableStream<Uint8Array>;
        const request = new Request(`http://${req.headers.host}/_metrics`, {
          method: "POST",
          headers,
          body,
          duplex: "half",
        } as RequestInit);
        const response = await handleMetrics(request);
        res.writeHead(response.status, { "Cache-Control": "no-store" }).end();
        return;
      }
      if (!url.startsWith("/data/") && url !== "/data" && !url.startsWith("/data?")) return next();
      const query = url.indexOf("?");
      const key = url.slice("/data/".length, query === -1 ? undefined : query);
      const manifest = key === "manifest.json";
      if (!manifest && !isBrowserAsset(key)) {
        res.writeHead(404).end();
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD" }).end();
        return;
      }

      try {
        const file = await datasetFile(root, key);
        if (!file) {
          res.writeHead(404).end();
          return;
        }
        const body = manifest ? await readPublicManifest(file.path) : undefined;
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": body === undefined ? file.size : Buffer.byteLength(body),
          "Cache-Control": manifest ? "no-cache" : "public, max-age=31536000, immutable",
        });
        if (req.method === "HEAD") res.end();
        else if (body !== undefined) res.end(body);
        else await pipeline(createReadStream(file.path), res);
      } catch (error) {
        if (res.destroyed || res.headersSent) return;
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          res.writeHead(404).end();
          return;
        }
        config.logger.error(`Cannot serve dataset ${key}: ${String(error)}`);
        res.writeHead(500).end();
      }
    });
  }

  return {
    name: "dataset-server",
    configureServer: configure,
    configurePreviewServer: configure,
  };
}
