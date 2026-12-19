// R2 transfers for the Cloudflare deployment (run from anywhere):
//   node apps/website/scripts/r2.ts sync [--local]        upload dataset + retained app/derived assets, manifest last
//   node apps/website/scripts/r2.ts prune [--local]       after deploy, keep three dataset revisions
//   node apps/website/scripts/r2.ts verify-retention [--local]  check rollback assets and repair projections
//   node apps/website/scripts/r2.ts prepare [--local]      restore build sources and choose site vs. projection release
//   node apps/website/scripts/r2.ts data-pull [--local] [--reuse-local]  verify and restore dataset files
//   node apps/website/scripts/r2.ts state-pull [--local]  restore .data/state from R2
//   node apps/website/scripts/r2.ts state-push [--local]  save .data/state to R2
// Remote access uses bucket-scoped R2 credentials, never a deployment token.
import { appendFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { S3ServiceException } from "@aws-sdk/client-s3";
import { getPlatformProxy, unstable_readConfig } from "wrangler";
import { openRemoteBucket } from "./r2-remote.ts";
import { statePull, statePush } from "./state-archive.ts";
import { DERIVED_DATA_PREFIXES, isDerivedDataKey } from "../derived-assets.ts";
import type {
  Asset,
  DatasetManifest,
  ReferenceData,
  SpeciesRecord,
} from "../../../packages/pokemon-data/src/index.ts";
import { atomicWrite, canonicalJson, isFileError } from "../../../tools/data/src/state.ts";
import { publicManifest } from "../browser-assets.ts";
import { projectMovePreviews } from "../src/lib/data/move-previews.ts";
import {
  RELEASE_PREFIX,
  REVISION_ID,
  browserAssets,
  checkRevision,
  packSource,
  projectionFingerprint,
  sha256,
  sourceAssets,
  unpackSource,
  type Release,
} from "./release.ts";
import { projectMoveMembership, type RelatedPokemon } from "../src/lib/data/catalogue.ts";
import { projectMoveLearners, type LearnerIdentity } from "../src/lib/data/moveset.ts";
import { buildBreedingIndex, projectBreeding } from "../src/lib/server/breeding.ts";
import { projectRelatedIdentity } from "../src/lib/server/catalogue.ts";

const WEBSITE = fileURLToPath(new URL("..", import.meta.url));
const ROOT = join(WEBSITE, "..", "..");
const CONFIG = join(WEBSITE, "wrangler.jsonc");
const DATA_DIR = join(ROOT, ".data", "dataset");
const IMMUTABLE_DIR = join(WEBSITE, "build", "_app", "immutable");
const DERIVED_DIRS = Object.fromEntries(
  DERIVED_DATA_PREFIXES.map((prefix) => [prefix, join(WEBSITE, "build", prefix)]),
) as Record<(typeof DERIVED_DATA_PREFIXES)[number], string>;
const STATE_DIR = join(ROOT, ".data", "state");
// Never served: the Worker only exposes the dataset, _app/immutable/* and pinned derived data.
const REVISION_HISTORY_KEY = "state/deployed-revisions.json";
const DATA_REVISIONS_PREFIX = "data/revisions/";
const RETAINED_REVISIONS = 3;
const CONCURRENCY = 16;
const ATTEMPTS = 5;

const CONTENT_TYPES: Record<string, string> = {
  ".json": "application/json",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export interface Store {
  head(key: string): Promise<{ size: number; sha256?: ArrayBuffer; md5?: ArrayBuffer } | null>;
  get(key: string): Promise<Uint8Array | null>;
  put(
    key: string,
    body: Uint8Array<ArrayBuffer>,
    contentType: string,
    sha256?: string,
  ): Promise<void>;
  close(): Promise<void>;
}

interface RevisionStore extends Pick<Store, "get" | "put"> {
  uploaded(key: string): Promise<Date | null>;
  list(options: { prefix: string; delimiter?: string; cursor?: string }): Promise<
    {
      objects: { key: string; size: number; checksums?: { sha256?: ArrayBuffer } }[];
      delimitedPrefixes: string[];
    } & ({ truncated: false } | { truncated: true; cursor: string })
  >;
  delete(keys: string[]): Promise<void>;
}

// The subset of the Workers R2Bucket binding used here (Node has no Workers globals).
export interface Bucket {
  head(key: string): Promise<{
    size: number;
    uploaded: Date;
    checksums: { sha256?: ArrayBuffer; md5?: ArrayBuffer };
  } | null>;
  list: RevisionStore["list"];
  delete: RevisionStore["delete"];
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | Uint8Array | null>;
  put(
    key: string,
    body: Uint8Array,
    options: { httpMetadata: { contentType: string }; sha256?: string },
  ): Promise<unknown>;
}

/** Retry individual idempotent calls without logging SDK requests or credentials. */
export async function withRetry<T>(
  label: string,
  run: () => Promise<T>,
  attempts = ATTEMPTS,
  baseDelayMs = 500,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const status =
        error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
      if (attempt >= attempts || (status && status < 500 && status !== 408 && status !== 429))
        throw error;
      const delay = baseDelayMs * 2 ** (attempt - 1);
      console.warn(`${label} failed (attempt ${attempt}/${attempts}), retrying in ${delay}ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

async function openStore(
  local: boolean,
  operations: Record<string, number>,
): Promise<Store & RevisionStore> {
  const request = <T>(label: string, run: () => Promise<T>) =>
    withRetry(label, () => {
      const method = label.split(" ", 1)[0]!;
      operations[method] = (operations[method] ?? 0) + 1;
      return run();
    });
  const { env, dispose } = local
    ? await getPlatformProxy<{ DATA: Bucket }>({
        configPath: CONFIG,
        persist: { path: join(WEBSITE, ".wrangler", "state", "v3") },
      })
    : openRemoteBucket(
        unstable_readConfig({ config: CONFIG }).r2_buckets.find((entry) => entry.binding === "DATA")
          ?.bucket_name,
      );
  return {
    head: (key) =>
      request(`head ${key}`, async () => {
        const object = await env.DATA.head(key);
        return (
          object && {
            size: object.size,
            sha256: object.checksums.sha256,
            md5: object.checksums.md5,
          }
        );
      }),
    get: (key) =>
      request(`get ${key}`, async () => {
        const object = await env.DATA.get(key);
        return object && "arrayBuffer" in object
          ? new Uint8Array(await object.arrayBuffer())
          : object;
      }),
    put: (key, body, contentType, sha256) =>
      request(`put ${key}`, async () => {
        await env.DATA.put(key, body, { httpMetadata: { contentType }, sha256 });
      }),
    uploaded: (key) =>
      request(`head ${key}`, async () => (await env.DATA.head(key))?.uploaded ?? null),
    list: (options) => request(`list ${options.prefix}`, () => env.DATA.list(options)),
    delete: (keys) => request(`delete ${keys.length} objects`, () => env.DATA.delete(keys)),
    close: dispose,
  };
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

async function pool<T>(items: readonly T[], run: (item: T) => Promise<void>) {
  let next = 0;
  async function worker() {
    while (next < items.length) await run(items[next++]!);
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

type UploadStore = Store & Pick<RevisionStore, "list">;
type Remote = { size: number; sha256?: ArrayBuffer };

async function inventory(store: UploadStore, prefix: string) {
  const objects = new Map<string, Remote>();
  let cursor: string | undefined;
  do {
    const page = await store.list({ prefix, cursor });
    for (const item of page.objects)
      objects.set(item.key, { size: item.size, sha256: item.checksums?.sha256 });
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

interface Upload {
  key: string;
  path: string;
  expected?: Asset;
}

/** Never overwrite an immutable key. Older uploads without checksums require a byte comparison. */
async function uploadImmutable(
  store: UploadStore,
  prefix: string,
  files: Upload[],
  known?: Record<string, string>,
) {
  const remote = await inventory(store, prefix);
  let uploaded = 0;
  let bytes = 0;
  const hashes: Record<string, string> = {};
  await pool(files, async ({ key, path, expected }) => {
    const existing = remote.get(key);
    if (
      expected &&
      existing?.size === expected.bytes &&
      existing.sha256 &&
      Buffer.from(existing.sha256).toString("hex") === expected.sha256
    )
      return;
    const body = await readFile(path);
    const hash = sha256(body);
    if (expected && (expected.bytes !== body.length || expected.sha256 !== hash)) {
      throw new Error(`Local asset ${key} does not match the manifest`);
    }
    if (!expected) hashes[key] = hash;
    if (known?.[key] && known[key] !== hash)
      throw new Error(`Immutable object ${key} differs in content; refusing to overwrite`);
    if (existing) {
      if (existing.size === body.length) {
        if (!existing.sha256 && known?.[key] === hash) return;
        const checksum = existing.sha256 ?? (await store.head(key))?.sha256;
        if (checksum) {
          if (Buffer.from(checksum).toString("hex") === hash) return;
        } else {
          const previous = await store.get(key);
          if (previous && body.equals(previous)) return;
        }
      }
      throw new Error(`Immutable object ${key} differs in content; refusing to overwrite`);
    }
    await store.put(key, body, CONTENT_TYPES[extname(key)] ?? "application/octet-stream", hash);
    uploaded++;
    bytes += body.byteLength;
  });
  return { uploaded, bytes, hashes };
}

async function readRelease(store: Pick<Store, "get">, revision: string) {
  const body = await store.get(`${RELEASE_PREFIX}${revision}/ready.json`);
  if (!body) return undefined;
  const release: Release = JSON.parse(new TextDecoder().decode(body));
  if (
    release.manifest.datasetRevision !== revision ||
    !REVISION_ID.test(release.archive) ||
    !REVISION_ID.test(release.projection) ||
    !Object.keys(release.derived).length
  ) {
    throw new Error(`Invalid completion marker for ${revision}`);
  }
  checkRevision(release.manifest);
  return release;
}

export async function sync(
  store: UploadStore,
  directories = { data: DATA_DIR, immutable: IMMUTABLE_DIR, ...DERIVED_DIRS },
  siteOnly = false,
) {
  const manifest: DatasetManifest = JSON.parse(
    await readFile(join(directories.data, "manifest.json"), "utf8"),
  );
  checkRevision(manifest);
  const revision = manifest.datasetRevision;
  const base = `${RELEASE_PREFIX}${revision}/`;
  const prior = await readRelease(store, revision);
  const projection = await projectionFingerprint();
  if (
    siteOnly &&
    (!prior ||
      prior.projection !== projection ||
      readRevision(await publishedManifest(store)) !== revision)
  ) {
    throw new Error("Site-only release requires the current verified dataset and projection");
  }
  const groups = await Promise.all(
    DERIVED_DATA_PREFIXES.map(async (kind) => {
      const dir = directories[kind];
      const prefix = `${kind}/${revision}/`;
      const files = (await listFiles(dir)).map((path) => {
        const key = `${kind}/${relative(dir, path).split(sep).join("/")}`;
        if (!key.startsWith(prefix) || !isDerivedDataKey(key))
          throw new Error(`Invalid immutable derived asset ${key}`);
        return { key, path };
      });
      if (!files.length) throw new Error(`Missing ${kind} projections`);
      return { prefix, files };
    }),
  );
  const files = (await listFiles(directories.immutable)).map((path) => ({
    key: `_app/immutable/${relative(directories.immutable, path).split(sep).join("/")}`,
    path,
  }));
  const totals = { uploaded: 0, bytes: 0 };
  const upload = async (prefix: string, uploads: Upload[]) => {
    const result = await uploadImmutable(store, prefix, uploads, prior?.derived);
    totals.uploaded += result.uploaded;
    totals.bytes += result.bytes;
    return result.hashes;
  };
  const derived: Record<string, string> = {};
  for (const group of groups) Object.assign(derived, await upload(group.prefix, group.files));
  if (prior && canonicalJson(derived) !== canonicalJson(prior.derived)) {
    throw new Error("Derived inventory changed without a new dataset revision");
  }
  await upload("_app/immutable/", files);
  let archive = prior?.archive;
  if (!archive) {
    const source = await packSource(directories.data, manifest);
    archive = sha256(source);
    const key = `${base}${archive}.jsonl.gz`;
    const existing = await store.head(key);
    if (existing) {
      if (
        existing.size !== source.byteLength ||
        (existing.sha256
          ? Buffer.from(existing.sha256).toString("hex") !== archive
          : !source.equals((await store.get(key)) ?? new Uint8Array()))
      ) {
        throw new Error(`Immutable source archive ${key} differs in content`);
      }
    } else {
      await store.put(key, source, "application/gzip", archive);
      totals.uploaded++;
      totals.bytes += source.length;
    }
    await upload(
      `${DATA_REVISIONS_PREFIX}${revision}/`,
      browserAssets(manifest).map((expected) => ({
        key: `data/${expected.path}`,
        path: join(directories.data, expected.path),
        expected,
      })),
    );
  }
  if (!siteOnly) {
    // Preserve the last pre-split publication even if its first retention check
    // never ran. Older open tabs still use its whole-species and search URLs.
    const live = await store.get("data/manifest.json");
    if (live && JSON.parse(new TextDecoder().decode(live)).schemaVersion === 3) {
      const inventoryKey = `${DATA_REVISIONS_PREFIX}${readRevision(live)}/rollback-files.json`;
      if (!(await store.head(inventoryKey)))
        await store.put(inventoryKey, Buffer.from(live), "application/json");
    }
    // Committing the private inventory first makes an interrupted publish resumable.
    const receipt = Buffer.from(
      canonicalJson({ manifest, archive, projection, derived } satisfies Release),
    );
    await store.put(`${base}ready.json`, receipt, "application/json", sha256(receipt));
    const pointer = Buffer.from(canonicalJson(publicManifest(manifest)));
    await store.put("data/manifest.json", pointer, "application/json", sha256(pointer));
  }
  console.log(
    JSON.stringify({
      event: "release_upload",
      revision,
      siteOnly,
      reusedDataset: !!prior,
      ...totals,
    }),
  );
}

function readRevision(manifest: Uint8Array | null): string {
  const parsed: unknown = manifest && JSON.parse(new TextDecoder().decode(manifest));
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("datasetRevision" in parsed) ||
    typeof parsed.datasetRevision !== "string" ||
    !REVISION_ID.test(parsed.datasetRevision)
  )
    throw new Error("data/manifest.json has no valid dataset revision");
  return parsed.datasetRevision;
}

async function listPrefix(store: RevisionStore, prefix: string, delimiter?: string) {
  const entries: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await store.list({ prefix, delimiter, cursor });
    if (delimiter) entries.push(...page.delimitedPrefixes);
    else for (const { key } of page.objects) entries.push(key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return entries;
}

async function listRevisions(store: RevisionStore, prefix: string) {
  return (await listPrefix(store, prefix, "/"))
    .filter((key) => key.startsWith(prefix) && key.endsWith("/"))
    .map((key) => key.slice(prefix.length, -1))
    .filter((revision) => REVISION_ID.test(revision));
}

/** Call only after deploying the build whose manifest was published by sync. */
export async function pruneRevisions(store: RevisionStore, deployed: string) {
  if (readRevision(await store.get("data/manifest.json")) !== deployed)
    throw new Error("Bucket manifest does not match the deployed dataset revision");

  const revisions = await listRevisions(store, DATA_REVISIONS_PREFIX);
  if (!revisions.includes(deployed)) throw new Error("Deployed dataset is missing from R2");

  const saved = await store.get(REVISION_HISTORY_KEY);
  let history: string[];
  if (saved) {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(saved));
    if (
      !Array.isArray(parsed) ||
      parsed.length < 1 ||
      parsed.length > RETAINED_REVISIONS ||
      !parsed.every((id): id is string => typeof id === "string" && REVISION_ID.test(id)) ||
      new Set(parsed).size !== parsed.length
    )
      throw new Error("R2 deployed revision history is invalid");
    history = parsed;
  } else {
    // Immutable root files date from the first upload, even when a deploy reuses
    // a revision. The oldest bucket layout predates the standalone games file.
    const dated = await Promise.all(
      revisions.map(async (revision) => {
        const prefix = `${DATA_REVISIONS_PREFIX}${revision}/`;
        const uploaded =
          (await store.uploaded(`${prefix}games.json`)) ??
          (await store.uploaded(`${prefix}references.json`));
        if (!uploaded || !Number.isFinite(uploaded.getTime()))
          throw new Error(`Cannot determine upload date of dataset revision ${revision}`);
        return { revision, uploaded: uploaded.getTime() };
      }),
    );
    history = dated.sort((a, b) => b.uploaded - a.uploaded).map(({ revision }) => revision);
  }

  const keep = [deployed, ...history.filter((revision) => revision !== deployed)].slice(
    0,
    RETAINED_REVISIONS,
  );
  if (keep.some((revision) => !revisions.includes(revision)))
    throw new Error("A retained dataset revision is missing from R2");
  // Write the keep set before deleting so an interrupted prune can safely resume.
  if (!saved || keep.some((revision, i) => revision !== history[i]))
    await store.put(
      REVISION_HISTORY_KEY,
      new TextEncoder().encode(JSON.stringify(keep)),
      "application/json",
    );

  for (const prefix of [
    ...DERIVED_DATA_PREFIXES.map((name) => `${name}/`),
    RELEASE_PREFIX,
    DATA_REVISIONS_PREFIX,
  ]) {
    const candidates =
      prefix === DATA_REVISIONS_PREFIX ? revisions : await listRevisions(store, prefix);
    for (const revision of candidates) {
      if (keep.includes(revision)) continue;
      const keys = await listPrefix(store, `${prefix}${revision}/`);
      for (let i = 0; i < keys.length; i += 1000) await store.delete(keys.slice(i, i + 1000));
    }
  }
  console.log(`Retained ${keep.length} dataset revisions.`);
}

async function publishedManifest(store: Pick<Store, "get">) {
  const manifest = await store.get("data/manifest.json");
  if (!manifest) throw new Error("data/manifest.json is not in the bucket; run sync once first");
  return manifest;
}

async function restoreSource(store: Pick<Store, "get">, release: Release, dataDir: string) {
  const key = `${RELEASE_PREFIX}${release.manifest.datasetRevision}/${release.archive}.jsonl.gz`;
  const archive = await store.get(key);
  if (!archive) throw new Error(`Missing private source archive ${key}`);
  await unpackSource(release, archive, async (asset, body) => {
    const target = join(dataDir, asset.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  });
}

/** CI restores only the private source stream. Local dev also needs browser assets. */
export async function dataPull(
  store: Pick<Store, "get">,
  { reuseLocal = false, dataDir = DATA_DIR, sourcesOnly = false } = {},
) {
  const live = await publishedManifest(store);
  const revision = readRevision(live);
  const release = await readRelease(store, revision);
  const publicData = JSON.parse(new TextDecoder().decode(live));
  const manifest: DatasetManifest = release
    ? {
        ...publicData,
        files: {
          ...publicData.files,
          references: release.manifest.files.references,
          pokemon: release.manifest.files.pokemon,
        },
      }
    : publicData;
  if (!manifest.files?.pokemon || !manifest.files.references)
    throw new Error("Missing private source inventory");
  if (release) {
    checkRevision(manifest);
    await restoreSource(store, release, dataDir);
  }
  // Old publications stored their source as individual files. Upgrade them offline.
  const assets = release ? [] : sourceAssets(manifest);
  if (!sourcesOnly && manifest.schemaVersion === 4) assets.push(...browserAssets(manifest));
  let reused = 0;
  await pool(assets, async ({ path, sha256: expected, bytes }) => {
    const target = join(dataDir, path);
    if (reuseLocal) {
      try {
        const cached = await readFile(target);
        if (cached.length === bytes && sha256(cached) === expected) {
          reused++;
          return;
        }
      } catch (error) {
        if (!isFileError(error, "ENOENT")) throw error;
      }
    }
    const body = await store.get(`data/${path}`);
    if (!body) throw new Error(`Manifest asset data/${path} is missing from the bucket`);
    if (bytes !== body.byteLength || sha256(body) !== expected)
      throw new Error(`Manifest asset data/${path} does not match its SHA-256`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  });
  await atomicWrite(join(dataDir, "manifest.json"), canonicalJson(manifest));
  console.log(
    `Restored ${revision}: ${release ? "private source archive" : "legacy sources"}, ${reused} cached assets, ${assets.length - reused} individual downloads.`,
  );
  return release && release.projection === (await projectionFingerprint()) ? "site" : "projections";
}

/** Read historical inventories without interpreting older layouts as today's schema. */
function legacyKeys(files: unknown): string[] {
  if (!files || typeof files !== "object") return [];
  if ("path" in files && typeof files.path === "string") return [`data/${files.path}`];
  return Object.values(files).flatMap(legacyKeys);
}

/** Verify complete releases by listing prefixes, not by opening every object. */
export async function verifyRetention(store: RevisionStore) {
  const manifest = await publishedManifest(store);
  const live = readRevision(manifest);
  const revisions = await listRevisions(store, DATA_REVISIONS_PREFIX);
  if (!revisions.includes(live)) throw new Error("Live dataset is missing from R2");

  for (const revision of revisions) {
    const root = `${DATA_REVISIONS_PREFIX}${revision}/`;
    const inventoryKey = `${root}rollback-files.json`;
    const [base, learners, breeding, previews, release] = await Promise.all([
      listPrefix(store, root),
      listPrefix(store, `learners/${revision}/`),
      listPrefix(store, `breeding/${revision}/`),
      listPrefix(store, `move-previews/${revision}/`),
      readRelease(store, revision),
    ]);
    const present = new Set([...base, ...learners, ...breeding, ...previews]);
    if (release) {
      const archive = `${RELEASE_PREFIX}${revision}/${release.archive}.jsonl.gz`;
      if (!(await store.uploaded(archive)))
        throw new Error(`Missing private source archive ${archive}`);
      for (const { path } of browserAssets(release.manifest)) {
        if (!present.has(`data/${path}`)) throw new Error(`Rollback asset data/${path} is missing`);
      }
      const missing = Object.keys(release.derived).filter((key) => !present.has(key));
      if (missing.length) {
        const temp = await mkdtemp(join(tmpdir(), "pokemouille-repair-"));
        try {
          await restoreSource(store, release, temp);
          await repairDerived(
            store,
            revision,
            present,
            sourceAssets(release.manifest)
              .slice(1)
              .map(({ path }) => `data/${path}`),
            (key) => readFile(join(temp, key.slice(5))),
            release.derived,
          );
        } finally {
          await rm(temp, { recursive: true, force: true });
        }
        for (const key of missing)
          if (!present.has(key)) throw new Error(`Failed to restore ${key}`);
      }
    } else {
      const archived = revision === live ? manifest : await store.get(inventoryKey);
      if (archived) {
        for (const key of legacyKeys(JSON.parse(new TextDecoder().decode(archived)).files)) {
          if (!present.has(key)) throw new Error(`Rollback asset ${key} is missing`);
        }
      } else {
        console.warn(
          `::warning::${revision} has no historical manifest; base completeness is unverified.`,
        );
      }
      const species = base.filter(
        (key) => key.startsWith(`${root}pokemon/`) && /\/pokemon\/[1-9]\d*\.json$/.test(key),
      );
      await repairDerived(store, revision, present, species, (key) => store.get(key));
      if (revision === live && !present.has(inventoryKey))
        await store.put(inventoryKey, Buffer.from(manifest), "application/json");
    }
    console.log(`Checked retained assets for ${revision}.`);
  }
}

async function repairDerived(
  store: RevisionStore,
  revision: string,
  present: Set<string>,
  species: string[],
  get: (key: string) => Promise<Uint8Array | null>,
  expected?: Record<string, string>,
) {
  const decoder = new TextDecoder();
  const references = await get(`${DATA_REVISIONS_PREFIX}${revision}/references.json`);
  if (!references) throw new Error(`Missing references for ${revision}`);
  const refs = JSON.parse(decoder.decode(references)) as ReferenceData;
  if (!species.length || !refs.moves.length) throw new Error(`No species or moves for ${revision}`);
  async function repair(key: string, value: unknown) {
    const body = Buffer.from(JSON.stringify(value));
    const hash = sha256(body);
    if (expected && expected[key] !== hash)
      throw new Error(`Rebuilt projection differs from retained ${key}`);
    await store.put(key, body, "application/json", hash);
    present.add(key);
  }
  for (const group of refs.versionGroups) {
    for (const lang of ["en", "fr", "ja"] as const) {
      const key = `move-previews/${revision}/${lang}/${group.id}.json`;
      if (!present.has(key)) await repair(key, projectMovePreviews(refs.moves, lang, group.id));
    }
  }
  const missingLearners = new Set(
    refs.moves.map(({ id }) => id).filter((id) => !present.has(`learners/${revision}/${id}.json`)),
  );
  const missingBreeding = species
    .map((key) => Number(key.slice(key.lastIndexOf("/") + 1, -5)))
    .filter((id) => !present.has(`breeding/${revision}/${id}.json`));
  const canBreed = !!refs.eggGroups?.length;
  if (!canBreed && missingBreeding.length)
    console.warn(`::warning::${revision} predates egg-group data; breeding cannot be backfilled.`);
  if (!missingLearners.size && (!canBreed || !missingBreeding.length)) return;
  const byMove = new Map<number, (LearnerIdentity & Pick<RelatedPokemon, "learnsets">)[]>();
  const visitSpecies = (visit?: (record: SpeciesRecord) => void) =>
    pool(species, async (key) => {
      const bytes = await get(key);
      if (!bytes) throw new Error(`Missing ${key}`);
      const record = JSON.parse(decoder.decode(bytes)) as SpeciesRecord;
      if (key !== `${DATA_REVISIONS_PREFIX}${revision}/pokemon/${record.id}.json`)
        throw new Error(`Species ID mismatch in ${key}`);
      if (visit && !Array.isArray(record.eggGroupIds))
        throw new Error(`Missing egg-group membership in ${key}`);
      visit?.(record);
      if (!missingLearners.size) return;
      for (const variety of record.varieties) {
        let identity: LearnerIdentity | undefined;
        for (const [moveId, learnsets] of projectMoveMembership(variety.learnsets)) {
          if (!missingLearners.has(moveId)) continue;
          identity ??= projectRelatedIdentity(record, variety);
          const rows = byMove.get(moveId) ?? [];
          rows.push({ ...identity, learnsets });
          byMove.set(moveId, rows);
        }
      }
    });
  const breedingIndex =
    canBreed && missingBreeding.length
      ? await buildBreedingIndex(revision, refs, visitSpecies)
      : undefined;
  if (!breedingIndex) await visitSpecies();
  await pool([...missingLearners], async (id) => {
    await repair(`learners/${revision}/${id}.json`, projectMoveLearners(id, byMove.get(id) ?? []));
  });
  if (breedingIndex) {
    await pool(missingBreeding, async (id) => {
      const projection = projectBreeding(breedingIndex, id);
      if (!projection) throw new Error(`Missing breeding source for species ${id}`);
      await repair(`breeding/${revision}/${id}.json`, projection);
    });
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      local: { type: "boolean", default: false },
      "reuse-local": { type: "boolean", default: false },
      "site-only": { type: "boolean", default: false },
    },
  });
  const commands = {
    sync: (store: UploadStore) => sync(store, undefined, values["site-only"]),
    prune: async (store: RevisionStore) =>
      pruneRevisions(store, readRevision(await readFile(join(DATA_DIR, "manifest.json")))),
    "verify-retention": verifyRetention,
    prepare: async (store: Store) => {
      const plan = await dataPull(store, { sourcesOnly: true });
      console.log(`Release plan: ${plan}`);
      if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `plan=${plan}\n`);
    },
    "data-pull": (store: Store) => dataPull(store, { reuseLocal: values["reuse-local"] }),
    "state-pull": (store: Store) => statePull(store, STATE_DIR),
    "state-push": (store: Store) => statePush(store, STATE_DIR),
  };
  const command = commands[positionals[0] as keyof typeof commands];
  if (!command) {
    console.error(
      `Usage: node apps/website/scripts/r2.ts <${Object.keys(commands).join("|")}> [--local] [--reuse-local]`,
    );
    process.exitCode = 1;
    return;
  }
  const operations: Record<string, number> = {};
  const start = Date.now();
  const store = await openStore(values.local, operations);
  try {
    await command(store);
  } finally {
    await store.close();
    const metrics = {
      event: "r2_operations",
      command: positionals[0],
      durationMs: Date.now() - start,
      operations,
    };
    console.log(JSON.stringify(metrics));
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(
        process.env.GITHUB_STEP_SUMMARY,
        `- R2 ${metrics.command}: ${metrics.durationMs} ms, ${Object.entries(operations)
          .map(([name, count]) => `${count} ${name}`)
          .join(", ")}\n`,
      );
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main();
