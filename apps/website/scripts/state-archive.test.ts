import { createHash } from "node:crypto";
import { link, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { create, WriteEntry } from "tar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  canonicalJson,
  readJson,
  type RefreshRun,
  withWriterLock,
  writeJson,
} from "../../../tools/data/src/state.ts";
import type { Store } from "./r2.ts";
import { sha256 } from "./release.ts";
import { statePull, statePush } from "./state-archive.ts";

const key = "state/state.tar.gz";
const run: RefreshRun = {
  formatVersion: 1,
  id: "2a396943-be14-47eb-b057-ad7d399c0f07",
  endpoint: "https://example.test/graphql",
  operationRevision: sha256("operations"),
  startedAt: "2026-01-01T00:00:00.000Z",
  completedAt: null,
  phase: "extracting",
  speciesCursor: 0,
  speciesPages: [],
};
const ledger = { version: 1, attempts: [100, 100, 300], cooldownUntil: 500, lastObservedAt: 300 };
const data = { species: { aggregate: { max: { id: 25 }, count: 25 } } };
const cached = { data, dataHash: sha256(canonicalJson(data)), retrievedAt: run.startedAt };
const page = `responses/${run.id}/${sha256("before")}.json`;
const historical = `responses/5d3250d9-9271-491c-8eec-aac95e72d09c/${sha256("old")}.json`;
const schema = `responses/schema-988ed6c0-5144-4e16-ad12-a49deb99c9a9/${sha256("schema")}.json`;
let root: string;
let state: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pokemouille-state-archive-"));
  state = join(root, "state");
  await writeJson(join(state, "active.json"), run);
  await writeJson(join(state, "rate.json"), ledger);
  await writeJson(join(state, page), cached);
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

function member(path: string, value: unknown) {
  return new WriteEntry({ path }, JSON.stringify(value));
}

async function pack(...entries: WriteEntry[]) {
  const stream = create({ gzip: true, strict: true, preservePaths: true }, entries);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function bucket(body: Uint8Array) {
  const metadata: { size: number; sha256?: ArrayBuffer; md5?: ArrayBuffer } = {
    size: body.byteLength,
    sha256: Uint8Array.from(Buffer.from(sha256(body), "hex")).buffer,
  };
  return {
    metadata,
    head: async (name: string) => (name === key ? metadata : null),
    get: async (name: string) => (name === key ? body : null),
  };
}

describe("private ingestion archives", () => {
  it("round-trips active, historical and schema responses into a clean CI workspace", async () => {
    await writeJson(join(state, historical), cached);
    await writeJson(join(state, schema), cached);
    const put = vi.fn<Store["put"]>().mockResolvedValue(undefined);
    await statePush({ put }, state);
    const [name, body, type, checksum] = put.mock.calls[0]!;
    expect([name, type, checksum]).toEqual([key, "application/gzip", sha256(body)]);
    const restored = join(root, "fresh", "state");
    await statePull(bucket(body), restored);
    expect(await readJson(join(restored, "active.json"))).toEqual(run);
    expect(await readJson(join(restored, "rate.json"))).toEqual(ledger);
    for (const path of [page, historical, schema]) {
      expect(await readJson(join(restored, path))).toEqual(cached);
    }
    expect(await readdir(join(root, "fresh"))).toEqual(["state"]);
  });

  it("migrates a provider-MD5 ./ archive without weakening a local budget or losing local history", async () => {
    const remote = { ...ledger, attempts: [100, 200], lastObservedAt: 200, cooldownUntil: 900 };
    const body = await pack(
      new WriteEntry({ path: "./", type: "Directory" }),
      member("./active.json", run),
      member("./rate.json", remote),
      new WriteEntry({ path: "./responses/", type: "Directory" }),
      member(`./${historical}`, cached),
    );
    const store = bucket(body);
    delete store.metadata.sha256;
    store.metadata.md5 = Uint8Array.from(createHash("md5").update(body).digest()).buffer;
    await statePull(store, state);
    expect(await readJson(join(state, "rate.json"))).toEqual({
      ...ledger,
      attempts: [100, 100, 200, 300],
      cooldownUntil: 900,
    });
    expect(await readJson(join(state, historical))).toEqual(cached);
    expect(await readJson(join(`${state}.previous`, page))).toEqual(cached);
    expect(await readJson(join(`${state}.previous`, "rate.json"))).toEqual(ledger);
    const put = vi.fn<Store["put"]>().mockResolvedValue(undefined);
    await statePush({ put }, state);
    const [, uploaded, , checksum] = put.mock.calls[0]!;
    expect(checksum).toEqual(sha256(uploaded));
  });

  it("requires a verified size and checksum; never retries a failed SHA-256 as MD5", async () => {
    const body = await pack(member("active.json", run), member("rate.json", ledger));
    const store = bucket(body);
    store.metadata.size++;
    await expect(statePull(store, state)).rejects.toThrow("size mismatch");
    store.metadata.size--;
    store.metadata.md5 = Uint8Array.from(createHash("md5").update(body).digest()).buffer;
    store.metadata.sha256 = new ArrayBuffer(32);
    await expect(statePull(store, state)).rejects.toThrow("checksum mismatch");
    delete store.metadata.sha256;
    store.metadata.md5 = new ArrayBuffer(16);
    await expect(statePull(store, state)).rejects.toThrow("checksum mismatch");
    delete store.metadata.md5;
    await expect(statePull(store, state)).rejects.toThrow("no provider checksum");
    expect(await readJson(join(state, page))).toEqual(cached);
    expect(await readdir(root)).toEqual(["state"]);
  });

  it("rejects unsafe and partial archives before replacing any local files", async () => {
    const active = member("active.json", run);
    const rate = member("rate.json", ledger);
    const valid = await pack(active, rate);
    const noEndBlocks = gzipSync(gunzipSync(valid).subarray(0, -1024));
    const complete = {
      ...run,
      phase: "complete",
      completedAt: run.startedAt,
      speciesPages: [0],
      speciesCursor: 25,
    };
    for (const archive of [
      valid.subarray(0, -1),
      noEndBlocks,
      await pack(active),
      await pack(rate),
      await pack(member("active.json", { ...run, id: "../state" }), rate),
      await pack(member("active.json", complete), rate, member(historical, cached)),
      await pack(active, member("rate.json", { ...ledger, attempts: [200, 1] })),
      await pack(active, rate, member("./rate.json", ledger)),
      await pack(active, rate, member("../outside", {})),
      await pack(active, rate, member("responses/other/file.json", cached)),
      await pack(active, rate, member(page, { ...cached, data: { edited: true } })),
      await pack(active, rate, member("active.tmp", {})),
      await pack(
        active,
        rate,
        new WriteEntry({ path: page, type: "SymbolicLink", linkpath: "../outside" }),
      ),
      await pack(
        active,
        rate,
        new WriteEntry({ path: page, type: "Link", linkpath: "active.json" }),
      ),
    ]) {
      await expect(statePull(bucket(archive), state)).rejects.toThrow();
      expect(await readJson(join(state, page))).toEqual(cached);
      expect(await readJson(join(state, "rate.json"))).toEqual(ledger);
      expect(await readdir(root)).toEqual(["state"]);
    }
  });

  it("requires the actual active pages, not just enough cached response files", async () => {
    const complete = {
      ...run,
      phase: "complete",
      speciesCursor: 25,
      speciesPages: [0],
      completedAt: run.startedAt,
    };
    const prefix = `responses/${run.id}/`;
    const entries = [
      member(page, cached),
      member(`${prefix}${sha256("references")}.json`, cached),
      member(`${prefix}${sha256("after")}.json`, cached),
      member("active.json", complete),
      member("rate.json", ledger),
    ];
    const species = { species: [{ id: 25 }] };
    const path = `${prefix}${sha256("species")}.json`;
    await expect(
      statePull(bucket(await pack(...entries, member(path, cached))), state),
    ).rejects.toThrow("Missing cached responses");
    const pageData = { ...cached, data: species, dataHash: sha256(canonicalJson(species)) };
    await statePull(bucket(await pack(...entries, member(path, pageData))), state);
    expect(await readJson(join(state, "active.json"))).toEqual(complete);
  });

  it("retains a failed first request even before a responses directory exists", async () => {
    const target = join(root, "first");
    const body = await pack(member("active.json", run), member("rate.json", ledger));
    await statePull(bucket(body), target);
    expect(await readJson(join(target, "rate.json"))).toEqual(ledger);
  });

  it("does not upload corrupt or linked local files", async () => {
    const put = vi.fn<Store["put"]>().mockResolvedValue(undefined);
    await writeJson(join(state, page), { ...cached, dataHash: sha256("wrong") });
    await expect(statePush({ put }, state)).rejects.toThrow("Corrupt cached response");
    await writeJson(join(state, page), cached);
    await link(join(state, page), join(root, "second-link"));
    await expect(statePush({ put }, state)).rejects.toThrow("regular state file");
    expect(put).not.toHaveBeenCalled();
  });

  it("respects a running ingestion writer when saving or installing state", async () => {
    const body = await pack(member("active.json", run), member("rate.json", ledger));
    const put = vi.fn<Store["put"]>().mockResolvedValue(undefined);
    await withWriterLock(state, async () => {
      await expect(statePull(bucket(body), state)).rejects.toMatchObject({ code: "ELOCKED" });
      await expect(statePush({ put }, state)).rejects.toMatchObject({ code: "ELOCKED" });
    });
    expect(put).not.toHaveBeenCalled();
    expect(await readJson(join(state, page))).toEqual(cached);
    expect(await readdir(root)).toEqual(["state"]);
  });
});
