import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import type { Asset, DatasetManifest } from "../../../packages/pokemon-data/src/types.ts";
import { canonicalJson } from "../../../tools/data/src/state.ts";
import { isBrowserAsset, publicManifest } from "../browser-assets.ts";

export const RELEASE_PREFIX = "state/releases/";
export const REVISION_ID = /^[a-f0-9]{64}$/;
export interface Release {
  manifest: DatasetManifest;
  projection: string;
  archive: string;
  derived: Record<string, string>;
}

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

// Compare to the last successful publication, not just HEAD^: failed or skipped
// deployments must not turn a required data release into a site-only deployment.
export async function projectionFingerprint() {
  const root = new URL("../../../", import.meta.url);
  const shared = "packages/pokemon-data/src/";
  const files = ["tools/data/src/publish.ts", "tools/data/src/state.ts"];
  for (const path of (await readdir(new URL(shared, root), { recursive: true })).sort()) {
    if (path.endsWith(".ts")) files.push(shared + path.replaceAll("\\", "/"));
  }
  const hash = createHash("sha256");
  for (const file of files) {
    const source = await readFile(new URL(file, root), "utf8");
    hash.update(file).update("\0").update(source.replaceAll("\r\n", "\n")).update("\0");
  }
  return hash.digest("hex");
}

/** The archive is a gzip stream of the publisher's newline-terminated JSON files,
 * in manifest order. No archive member gets to choose a filesystem path. */
export function sourceAssets(manifest: DatasetManifest): Asset[] {
  const prefix = `revisions/${manifest.datasetRevision}/`;
  const { references, pokemon } = manifest.files;
  if (
    !REVISION_ID.test(manifest.datasetRevision) ||
    references.path !== `${prefix}references.json`
  ) {
    throw new Error("Invalid source references path");
  }
  const sources = [references];
  for (const [id, file] of Object.entries(pokemon)) {
    if (!/^[1-9]\d*$/.test(id) || file.path !== `${prefix}pokemon/${id}.json`) {
      throw new Error(`Invalid source species path: ${file.path}`);
    }
    sources.push(file);
  }
  if (sources.length !== manifest.counts.species + 1 || sources.length < 2)
    throw new Error("Incomplete source manifest");
  for (const file of sources) {
    if (!Number.isSafeInteger(file.bytes) || file.bytes <= 0 || !REVISION_ID.test(file.sha256)) {
      throw new Error(`Invalid source metadata: ${file.path}`);
    }
  }
  return sources;
}

export function browserAssets(manifest: DatasetManifest): Asset[] {
  const assets: Asset[] = [];
  const collect = (value: unknown) => {
    if (!value || typeof value !== "object") throw new Error("Invalid manifest entry");
    if ("path" in value) {
      const file = value as Asset;
      if (
        !file.path.startsWith(`revisions/${manifest.datasetRevision}/`) ||
        !isBrowserAsset(file.path) ||
        !REVISION_ID.test(file.sha256)
      ) {
        throw new Error(`Invalid published asset path: ${file.path}`);
      }
      assets.push(file);
    } else Object.values(value).forEach(collect);
  };
  collect(publicManifest(manifest).files);
  return assets;
}

/** Validate the same revision identity that offline publication commits. */
export function checkRevision(manifest: DatasetManifest) {
  const files: Record<string, { bytes: number; sha256: string }> = {};
  const prefix = `revisions/${manifest.datasetRevision}/`;
  for (const { path, sha256, bytes } of [...sourceAssets(manifest), ...browserAssets(manifest)]) {
    files[path.slice(prefix.length)] = { sha256, bytes };
  }
  if (
    sha256(canonicalJson({ schemaVersion: manifest.schemaVersion, files })) !==
    manifest.datasetRevision
  ) {
    throw new Error("File inventory does not match the dataset revision");
  }
}

export async function packSource(dir: string, manifest: DatasetManifest) {
  const chunks: Buffer[] = [];
  await pipeline(
    async function* () {
      for (const file of sourceAssets(manifest)) {
        const body = await readFile(join(dir, file.path));
        if (body.length !== file.bytes || sha256(body) !== file.sha256)
          throw new Error(`Corrupt source: ${file.path}`);
        yield body;
      }
    },
    createGzip(),
    async (stream) => {
      for await (const chunk of stream) chunks.push(chunk);
    },
  );
  return Buffer.concat(chunks);
}

/** Bound decompressed memory to one source record, and check its exact bytes before use. */
export async function unpackSource(
  release: Release,
  archive: Uint8Array,
  visit: (file: Asset, data: Buffer) => Promise<void>,
) {
  if (sha256(archive) !== release.archive)
    throw new Error("Private source archive checksum mismatch");
  const files = sourceAssets(release.manifest);
  let index = 0;
  let offset = 0;
  let body: Buffer | undefined;
  await pipeline([archive], createGunzip(), async (stream) => {
    for await (const chunk of stream) {
      let start = 0;
      while (start < chunk.length) {
        const file = files[index];
        if (!file) throw new Error("Extra bytes in private source archive");
        body ??= Buffer.allocUnsafe(file.bytes);
        const copied = chunk.copy(body, offset, start);
        start += copied;
        offset += copied;
        if (offset === file.bytes) {
          if (sha256(body) !== file.sha256)
            throw new Error(`Corrupt archived source: ${file.path}`);
          await visit(file, body);
          index++;
          offset = 0;
          body = undefined;
        }
      }
    }
  });
  if (index !== files.length) throw new Error("Incomplete private source archive");
}
