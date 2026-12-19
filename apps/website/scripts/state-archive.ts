import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  opendir,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { create, Parser, WriteEntry } from "tar";
import {
  isIngestionTimestamp,
  mergeRateLedgers,
  type RateLedger,
  validateCachedResponse,
  validateRateLedger,
} from "../../../tools/data/src/client.ts";
import {
  CACHE_VERSION,
  type RefreshRun,
  withWriterLock,
  writeJson,
} from "../../../tools/data/src/state.ts";
import type { Store } from "./r2.ts";
import { REVISION_ID, sha256 } from "./release.ts";

const STATE_KEY = "state/state.tar.gz";
const MIB = 1024 * 1024;
const MAX_COMPRESSED = 512 * MIB;
const MAX_CONTENT = 8192 * MIB;
const MAX_ENTRIES = 16_384;
const MAX_LEDGER = 64 * 1024;
// One 64 MiB GraphQL response plus the local timestamp and checksum envelope.
const MAX_RESPONSE = 64 * MIB + 1024;
const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const RUN_ID = new RegExp(`^${UUID}$`);
const RESPONSE_DIR = `responses/(?:schema-)?${UUID}`;
const DIRECTORY = new RegExp(`^(?:responses|${RESPONSE_DIR})$`);
const RESPONSE = new RegExp(`^${RESPONSE_DIR}/[a-f0-9]{64}\\.json$`);

const utf8 = new TextDecoder("utf-8", { fatal: true });

function validateRun(run: RefreshRun) {
  if (
    !run ||
    run.formatVersion !== CACHE_VERSION ||
    typeof run.id !== "string" ||
    !RUN_ID.test(run.id) ||
    typeof run.endpoint !== "string" ||
    !URL.canParse(run.endpoint) ||
    !["http:", "https:"].includes(new URL(run.endpoint).protocol) ||
    typeof run.operationRevision !== "string" ||
    !REVISION_ID.test(run.operationRevision) ||
    !isIngestionTimestamp(run.startedAt) ||
    !Number.isSafeInteger(run.speciesCursor) ||
    run.speciesCursor < 0 ||
    !Array.isArray(run.speciesPages) ||
    (run.speciesPages.length === 0) !== (run.speciesCursor === 0) ||
    !run.speciesPages.every(
      (cursor, i, pages) =>
        Number.isSafeInteger(cursor) &&
        (i === 0 ? cursor === 0 : cursor > pages[i - 1]!) &&
        cursor < run.speciesCursor,
    ) ||
    (run.phase === "extracting"
      ? run.completedAt !== null
      : run.phase !== "complete" ||
        run.speciesCursor === 0 ||
        !isIngestionTimestamp(run.completedAt))
  ) {
    throw new Error("Invalid ingestion checkpoint in active.json");
  }
}

/** Validate the same paths and bytes on both sides. Never let tar write to disk. */
class StateInventory {
  private paths = new Set<string>();
  private responses = new Map<string, { count: number; pages: Set<number>; encounters: boolean }>();
  private bytes = 0;
  private run?: RefreshRun;
  private ledger?: RateLedger;

  member(path: string, type: string, size: number): string {
    // GNU tar -C state . includes ./ and prefixes every member with ./.
    let name = path.replace(/^\.\//, "");
    if (type === "Directory") {
      name = path === "./" ? "." : name.replace(/\/$/, "");
      if (size !== 0 || (name !== "." && !DIRECTORY.test(name))) {
        throw new Error(`Unexpected state directory: ${path}`);
      }
    } else {
      let limit = 0;
      if (name === "active.json") limit = MIB;
      else if (name === "rate.json") limit = MAX_LEDGER;
      else if (RESPONSE.test(name)) limit = MAX_RESPONSE;
      if (type !== "File" || !Number.isSafeInteger(size) || size <= 0 || size > limit) {
        throw new Error(`Unexpected state entry or size: ${path}`);
      }
    }
    if (this.paths.has(name)) throw new Error(`Duplicate state entry: ${path}`);
    this.paths.add(name);
    this.bytes += size;
    if (this.paths.size > MAX_ENTRIES || this.bytes > MAX_CONTENT) {
      throw new Error("State archive exceeds entry or content limit");
    }
    return name;
  }

  check(name: string, body: Buffer) {
    const value = JSON.parse(utf8.decode(body));
    if (name === "active.json") {
      validateRun(value);
      this.run = value;
    } else if (name === "rate.json") {
      validateRateLedger(value);
      this.ledger = value;
    } else {
      validateCachedResponse(value, name);
      // Tar members can come before active.json. Keep only the page boundaries,
      // not the cached data, for matching that checkpoint once it arrives.
      const id = name.split("/")[1]!;
      const index = this.responses.get(id) ?? {
        count: 0,
        pages: new Set<number>(),
        encounters: false,
      };
      index.count++;
      if (Array.isArray(value.data.species)) {
        const cursor = value.data.species.at(-1)?.id;
        if (Number.isSafeInteger(cursor)) index.pages.add(cursor);
      }
      // Older refreshes predate the separate encounter references request.
      if (value.data.encounterLocations?.aggregate) index.encounters = true;
      this.responses.set(id, index);
    }
  }

  finish(): RateLedger {
    if (!this.run || !this.ledger) throw new Error("State requires active.json and rate.json");
    // A first request may have failed before writing any cache. Once pages have
    // been checkpointed, the initial census and references must also exist.
    const { id, speciesCursor, speciesPages, phase } = this.run;
    if (speciesPages.length) {
      const index = this.responses.get(id);
      if (
        !index ||
        index.count <
          speciesPages.length + 2 + Number(index.encounters) + Number(phase === "complete") ||
        !index.pages.has(speciesCursor) ||
        speciesPages.some((cursor) => cursor !== 0 && !index.pages.has(cursor))
      ) {
        throw new Error("Missing cached responses for active ingestion checkpoint");
      }
    }
    return this.ledger;
  }
}

async function fileSize(path: string) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1) throw new Error(`Not a regular state file: ${path}`);
  return stat.size;
}

async function* localEntries(
  root: string,
  inventory: StateInventory,
  prefix = "",
): AsyncGenerator<WriteEntry> {
  for await (const entry of await opendir(join(root, prefix))) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) {
      inventory.member(name, "Directory", 0);
      yield new WriteEntry({ path: `${name}/`, type: "Directory", mode: 0o700 });
      yield* localEntries(root, inventory, `${name}/`);
    } else {
      const path = join(root, name);
      inventory.member(name, "File", await fileSize(path));
      const body = await readFile(path);
      inventory.check(name, body);
      yield new WriteEntry({ path: name, mode: 0o600 }, body);
    }
  }
}

export async function statePush(store: Pick<Store, "put">, stateDir: string): Promise<void> {
  await withWriterLock(stateDir, async () => {
    if (!(await lstat(stateDir)).isDirectory()) throw new Error("Expected a state directory");
    const inventory = new StateInventory();
    const stream = create({ strict: true, gzip: true }, [localEntries(stateDir, inventory)]);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > MAX_COMPRESSED) throw new Error("Compressed state archive exceeds size limit");
      chunks.push(chunk);
    }
    inventory.finish();
    const archive = Buffer.concat(chunks, size);
    await store.put(STATE_KEY, archive, "application/gzip", sha256(archive));
    console.log(`Saved ${stateDir} (${size} compressed bytes).`);
  });
}

async function download(store: Pick<Store, "head" | "get">) {
  const head = await store.head(STATE_KEY);
  if (!head) throw new Error(`${STATE_KEY} is not in the bucket; run state-push once first`);
  if (!Number.isSafeInteger(head.size) || head.size <= 0 || head.size > MAX_COMPRESSED) {
    throw new Error("Invalid compressed state archive size");
  }
  const expected = head.sha256 ?? head.md5;
  if (!expected) throw new Error("State archive has no provider checksum");
  const archive = await store.get(STATE_KEY);
  if (!archive || archive.length !== head.size) throw new Error("State archive size mismatch");
  // Only legacy, single-part objects lack a stored SHA-256. Never downgrade a mismatch.
  const actual = head.sha256 ? sha256(archive) : createHash("md5").update(archive).digest("hex");
  if (actual !== Buffer.from(expected).toString("hex")) {
    throw new Error("State archive checksum mismatch");
  }
  return archive;
}

async function unpack(archive: Uint8Array, stage: string) {
  const inventory = new StateInventory();
  const parser = new Parser({ strict: true, platform: "posix", maxMetaEntrySize: 64 * 1024 });
  // Consume the entire gzip stream (including its CRC), bounding metadata and
  // padding as well as payloads. Buffer just one JSON document at a time.
  await pipeline([archive], createGunzip(), async (stream) => {
    let total = 0;
    let ended = false;
    let name = "";
    let body: Buffer | undefined;
    let offset = 0;
    for await (const chunk of stream) {
      const start = total;
      total += chunk.length;
      if (total > MAX_CONTENT + MAX_ENTRIES * 4096) throw new Error("State tar exceeds size limit");
      parser.push(chunk);
      for (let event = parser.next(); event; event = parser.next()) {
        if (event.type === "entry") {
          const { path, type, size } = event.entry;
          name = inventory.member(path, type, size);
          if (type === "Directory") {
            await mkdir(join(stage, name), { recursive: true });
          } else {
            body = Buffer.allocUnsafe(size);
            offset = 0;
          }
        } else if (event.type === "body") {
          body!.set(event.data, offset);
          offset += event.data.length;
        } else if (event.type === "entryEnd" && body) {
          if (offset !== body.length) throw new Error(`Truncated state entry: ${name}`);
          inventory.check(name, body);
          const path = join(stage, name);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, body, { flag: "wx", mode: 0o600 });
          body = undefined;
        } else if (event.type === "end") {
          ended = true;
        }
      }
      // Parser stops after the first null block. Only zero padding may follow it.
      if (ended && chunk.subarray(Math.max(0, parser.offset - start)).some(Boolean)) {
        throw new Error("Unexpected trailing state archive data");
      }
    }
    if (!ended || total < parser.offset + 512 || total % 512 !== 0) {
      throw new Error("Incomplete state tar archive");
    }
  });
  return inventory.finish();
}

async function install(stateDir: string, stage: string, ledger: RateLedger) {
  if (!(await lstat(stateDir)).isDirectory()) throw new Error("Expected a state directory");
  const local = await readdir(stateDir);
  if (local.includes("rate.json")) {
    const path = join(stateDir, "rate.json");
    if ((await fileSize(path)) > MAX_LEDGER) throw new Error("Local rate.json exceeds size limit");
    const previous: RateLedger = JSON.parse(utf8.decode(await readFile(path)));
    validateRateLedger(previous);
    await writeJson(join(stage, "rate.json"), mergeRateLedgers(previous, ledger));
  }

  // Keep the rollback directory outside the staging cleanup, even if both renames fail.
  const displaced = `${stage}.previous`;
  await rename(stateDir, displaced);
  try {
    await rename(stage, stateDir);
  } catch (error) {
    try {
      await rename(displaced, stateDir);
    } catch (rollback) {
      throw new AggregateError([error, rollback], `Previous state retained at ${displaced}`);
    }
    throw error;
  }
  if (!local.length) return rmdir(displaced);
  const backup = `${stateDir}.previous`;
  await rm(backup, { recursive: true, force: true });
  await rename(displaced, backup);
  console.log(`Previous ingestion state retained at ${backup}.`);
}

export async function statePull(
  store: Pick<Store, "get" | "head">,
  stateDir: string,
): Promise<void> {
  const archive = await download(store);
  const target = resolve(stateDir);
  await mkdir(dirname(target), { recursive: true });
  const stage = await mkdtemp(`${target}.restore-`);
  try {
    const ledger = await unpack(archive, stage);
    await withWriterLock(target, () => install(target, stage, ledger));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  console.log(`Restored ${target} (${archive.byteLength} compressed bytes).`);
}
