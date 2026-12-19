import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, preview, type InlineConfig } from "vite";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { isBrowserAsset } from "../browser-assets.ts";
import { datasetServer } from "./dataset-server.ts";

const revision = "a0".repeat(32);
const prefix = `revisions/${revision}`;

it("accepts only canonical schema 4 projection paths relative to the dataset root", () => {
  for (const file of [
    "games.json",
    "pokemon-references.json",
    "abilities/3.json",
    "details/25.json",
    "evolution/10.json",
    "encounters/10001/9.json",
    "search/en.json",
    "search/fr.json",
    "search/references/ja.json",
  ]) {
    expect(isBrowserAsset(`${prefix}/${file}`), file).toBe(true);
  }
  for (const path of [
    `data/${prefix}/games.json`,
    `revisions/${revision.toUpperCase()}/games.json`,
    `${prefix}0/games.json`,
    `${prefix}/search/de.json`,
    `${prefix}/search/references/en-US.json`,
    `${prefix}/details/01.json`,
    `${prefix}/abilities/0.json`,
    `${prefix}/evolution/-1.json`,
    `${prefix}/encounters/0/9.json`,
    `${prefix}/encounters/1/00.json`,
    `${prefix}/encounters/1.json`,
    `${prefix}/details/1.json/extra`,
    `${prefix}/details\\1.json`,
  ]) {
    expect(isBrowserAsset(path), path).toBe(false);
  }
});

describe.each(["dev", "preview"])("dataset server (%s)", (mode) => {
  let data: string;
  let base: string;

  beforeAll(async () => {
    const root = await mkdtemp(join(tmpdir(), "pokemouille-http-"));
    data = join(root, ".data", "dataset");
    await mkdir(join(data, prefix), { recursive: true });
    const assets = join(root, mode === "dev" ? "public" : "dist");
    await mkdir(assets);
    await writeFile(join(assets, "outside.txt"), "static");

    const host = { host: "127.0.0.1", port: 0 };
    const config: InlineConfig = {
      root,
      configFile: false,
      plugins: [datasetServer(data)],
      server: { ...host, watch: null, hmr: false },
      preview: host,
      optimizeDeps: { noDiscovery: true },
    };
    const server =
      mode === "dev" ? await (await createServer(config)).listen() : await preview(config);
    base = `${server.resolvedUrls!.local[0]}data/`;
    return async () => {
      await server.close();
      await rm(root, { recursive: true, force: true });
    };
  });

  it("serves the current manifest without source assets or stale metadata", async () => {
    const fields = { schemaVersion: 4, datasetRevision: revision, counts: { pokemon: 1 } };
    const files = { details: { 25: { path: `${prefix}/details/25.json` } }, pokemonReferences: {} };
    const source = { ...fields, files: { ...files, pokemon: {}, references: {} } };
    const path = join(data, "manifest.json");
    await writeFile(path, JSON.stringify(source));
    const url = `${base}manifest.json`;
    const manifest = await fetch(url);
    expect(manifest.headers.get("cache-control")).toBe("no-cache");
    expect(await manifest.json()).toEqual({ ...fields, files });
    const updated = { ...source, datasetRevision: "b".repeat(64) };
    await writeFile(path, JSON.stringify(updated));
    expect(await (await fetch(url)).json()).toEqual({ ...updated, files });
  });

  it("streams immutable JSON, handles HEAD and leaves other routes to Vite", async () => {
    const detail = '{"name":"ピカチュウ"}';
    const dir = join(data, prefix, "details");
    await mkdir(dir);
    await writeFile(join(dir, "25.json"), detail);
    const url = `${base}${prefix}/details/25.json?cache=1`;
    const response = await fetch(url);
    expect(response.headers.get("cache-control")).toContain("immutable");
    expect(await response.text()).toBe(detail);
    const head = await fetch(url, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe(String(Buffer.byteLength(detail)));
    expect(await head.text()).toBe("");
    const post = await fetch(url, { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
    expect(await (await fetch(new URL("/outside.txt", base))).text()).toBe("static");
  });

  it("rejects source files, missing projections, links and noncanonical request targets", async () => {
    const dir = join(data, prefix);
    await mkdir(join(dir, "pokemon"));
    await writeFile(join(dir, "pokemon", "25.json"), "private");
    await writeFile(join(dir, "references.json"), "private");
    await writeFile(join(dir, "rollback-files.json"), "private");
    await writeFile(join(dir, "games.json"), "[]");
    await symlink(join(dir, "pokemon"), join(dir, "evolution"), "junction");

    // Pass raw paths to HTTP rather than letting fetch normalize dot segments.
    for (const key of [
      "rollback-files.json",
      "pokemon/25.json",
      "references.json",
      "evolution/25.json",
      "details/26.json",
      "%67ames.json",
      "pokemon/../games.json",
    ]) {
      const { promise, resolve, reject } = Promise.withResolvers<number | undefined>();
      get(base, { path: `/data/${prefix}/${key}` }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on("error", reject);
      expect(await promise, key).toBe(404);
    }
  });
});
