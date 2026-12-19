import { canonicalJson } from "../../../tools/data/src/state.ts";
import { sha256 } from "./release.ts";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { dataPull, pruneRevisions, sync, verifyRetention, withRetry } from "./r2.ts";

vi.mock("wrangler", () => ({ getPlatformProxy: vi.fn() }));

const temporary: string[] = [];
const bodies = {
  "references.json":
    '{"moves":[{"id":85,"flavorTexts":[]}],"versionGroups":[{"id":25}],"eggGroups":[{"id":1}]}\n',
  "pokemon/1.json": '{"id":1,"name":"フシギダネ"}\n',
  "encounters/1/1.json": '{"pokemonId":1,"versionId":1,"rows":[]}\n',
  "details/1.json": '{"id":1}\n',
};
function snapshot(name: string) {
  const sources = { ...bodies, "games.json": JSON.stringify([name]) };
  const assets = Object.fromEntries(
    Object.entries(sources).map(([path, body]) => [
      path,
      { sha256: sha256(body), bytes: Buffer.byteLength(body) },
    ]),
  );
  const revision = sha256(canonicalJson({ schemaVersion: 4, files: assets }));
  const asset = (key: string) => ({ path: `revisions/${revision}/${key}`, ...assets[key] });
  const manifest = {
    datasetRevision: revision,
    schemaVersion: 4,
    counts: { species: 1 },
    files: {
      references: asset("references.json"),
      pokemon: { 1: asset("pokemon/1.json") },
      games: asset("games.json"),
      details: { 1: asset("details/1.json") },
      encounters: { 1: { 1: asset("encounters/1/1.json") } },
    },
  };
  return { revision, sources, manifest };
}
const first = snapshot("red");
const second = snapshot("gold");
const A = first.revision;
const B = second.revision;

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function build(revision: string) {
  const root = await mkdtemp(join(tmpdir(), "pokemouille-retained-assets-"));
  temporary.push(root);
  const directories = {
    data: join(root, "data"),
    immutable: join(root, "_app", "immutable"),
    learners: join(root, "learners"),
    breeding: join(root, "breeding"),
    "move-previews": join(root, "move-previews"),
  };
  await mkdir(join(directories.data, "revisions", revision), { recursive: true });
  await mkdir(directories.immutable, { recursive: true });
  await mkdir(join(directories.learners, revision), { recursive: true });
  await mkdir(join(directories.breeding, revision), { recursive: true });
  const { manifest, sources } = revision === A ? first : second;
  await writeFile(join(directories.data, "manifest.json"), JSON.stringify(manifest));
  for (const [file, text] of Object.entries(sources)) {
    const path = join(directories.data, "revisions", revision, file);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, text);
  }
  for (const lang of ["en", "ja", "fr"]) {
    const dir = join(directories["move-previews"], revision, lang);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "25.json"), "{}");
  }
  await writeFile(join(directories.immutable, `${revision}.js`), "export {};");
  await writeFile(join(directories.learners, revision, "85.json"), '{"moveId":85}');
  await writeFile(join(directories.breeding, revision, "1.json"), '{"speciesId":1}');
  return directories;
}

function bucket() {
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  const checksums = new Map<string, ArrayBuffer>();
  const writes: { key: string; contentType: string }[] = [];
  const store = {
    head: vi.fn(async (key: string) => {
      const body = objects.get(key);
      return body ? { size: body.byteLength, sha256: checksums.get(key) } : null;
    }),
    list: vi.fn(async ({ prefix }: { prefix: string }) => ({
      objects: [...objects.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, body]) => ({
          key,
          size: body.length,
          checksums: { sha256: checksums.get(key) },
        })),
      truncated: false as const,
      delimitedPrefixes: [],
    })),
    get: vi.fn(async (key: string) => objects.get(key) ?? null),
    put: vi.fn(
      async (key: string, body: Uint8Array<ArrayBuffer>, contentType: string, sha256?: string) => {
        if (sha256) checksums.set(key, Uint8Array.from(Buffer.from(sha256, "hex")).buffer);
        else checksums.delete(key);
        objects.set(key, body);
        writes.push({ key, contentType });
      },
    ),
    close: vi.fn(async () => {}),
  };
  return { store, objects, writes };
}

describe("retained asset sync", () => {
  it("uploads derived files as JSON before switching the manifest", async () => {
    const directories = await build(A);
    const { store, writes } = bucket();
    await sync(store, directories);
    expect(writes).toContainEqual({
      key: `learners/${A}/85.json`,
      contentType: "application/json",
    });
    expect(writes).toContainEqual({
      key: `breeding/${A}/1.json`,
      contentType: "application/json",
    });
    const keys = writes.map(({ key }) => key);
    expect(keys).toContain(`move-previews/${A}/ja/25.json`);
    expect(keys).toContain(`data/revisions/${A}/encounters/1/1.json`);
    expect(keys).toContain(`_app/immutable/${A}.js`);
    expect(keys).not.toContain(`data/revisions/${A}/references.json`);
    expect(keys).not.toContain(`data/revisions/${A}/pokemon/1.json`);
    expect(keys.slice(-2)).toEqual([`state/releases/${A}/ready.json`, "data/manifest.json"]);
  });

  it("retains proof of the old browser layout before switching away from schema 3", async () => {
    const { store, objects } = bucket();
    const previous = Buffer.from(JSON.stringify({ ...first.manifest, schemaVersion: 3 }));
    objects.set("data/manifest.json", previous);
    await sync(store, await build(B));
    expect(objects.get(`data/revisions/${A}/rollback-files.json`)).toEqual(previous);
  });

  it("retains earlier derived and app assets across a deployment with a different revision", async () => {
    const { store, objects, writes } = bucket();
    await sync(store, await build(A));
    const oldLearner = objects.get(`learners/${A}/85.json`);
    const oldBreeding = objects.get(`breeding/${A}/1.json`);
    writes.length = 0;
    await sync(store, await build(B));
    expect(objects.get(`learners/${A}/85.json`)).toBe(oldLearner);
    expect(objects.get(`breeding/${A}/1.json`)).toBe(oldBreeding);
    expect(objects.has(`breeding/${B}/1.json`)).toBe(true);
    expect(objects.has(`_app/immutable/${A}.js`)).toBe(true);
    expect(objects.has(`learners/${B}/85.json`)).toBe(true);
    expect(writes.some(({ key }) => key.includes(A))).toBe(false);
    expect(writes.at(-1)?.key).toBe("data/manifest.json");
    const live = JSON.parse(new TextDecoder().decode(objects.get("data/manifest.json")));
    expect(live.datasetRevision).toBe(B);
    expect(live.files).not.toHaveProperty("references");
    expect(live.files).not.toHaveProperty("pokemon");
    expect(objects.has(`move-previews/${A}/en/25.json`)).toBe(true);
  });

  it("publishes only the changed app chunk without touching the verified dataset on UI releases", async () => {
    const directories = await build(A);
    const { store, writes } = bucket();
    await expect(sync(store, directories, true)).rejects.toThrow("verified dataset");
    await sync(store, directories);
    writes.length = 0;
    store.get.mockClear();
    store.list.mockClear();
    store.head.mockClear();
    await rm(join(directories.data, "revisions"), { recursive: true });
    await writeFile(join(directories.immutable, "next.js"), "export const next = 1;");
    await sync(store, directories, true);
    expect(writes).toEqual([{ key: "_app/immutable/next.js", contentType: "text/javascript" }]);
    expect(store.list.mock.calls.some(([{ prefix }]) => prefix.startsWith("data/"))).toBe(false);
    expect(store.get.mock.calls.flat()).toEqual([
      `state/releases/${A}/ready.json`,
      "data/manifest.json",
    ]);
    expect(store.head).not.toHaveBeenCalled();
  });

  it("rejects a same-size checksum mismatch without reading or overwriting the object", async () => {
    const directories = await build(A);
    const { store, writes } = bucket();
    await sync(store, directories);
    writes.length = 0;
    const key = `learners/${A}/85.json`;
    await writeFile(join(directories.learners, A, "85.json"), '{"moveId":86}');

    await expect(sync(store, directories)).rejects.toThrow(`Immutable object ${key} differs`);
    expect(store.get).not.toHaveBeenCalledWith(key);
    expect(writes).toEqual([]);
  });

  it("still compares bytes when a legacy object has no stored checksum", async () => {
    const directories = await build(A);
    const { store, objects, writes } = bucket();
    const key = `learners/${A}/85.json`;
    objects.set(key, new TextEncoder().encode('{"moveId":85}'));

    await sync(store, directories);

    expect(store.get).toHaveBeenCalledWith(key);
    expect(writes.some((write) => write.key === key)).toBe(false);
  });

  it.each(["learners", "breeding"] as const)(
    "refuses conflicting immutable %s without publishing the manifest",
    async (prefix) => {
      const directories = await build(A);
      const { store, objects, writes } = bucket();
      const oldBody = new TextEncoder().encode("previous immutable content");
      const key = `${prefix}/${A}/${prefix === "learners" ? 85 : 1}.json`;
      objects.set(key, oldBody);
      await expect(sync(store, directories)).rejects.toThrow("refusing to overwrite");
      expect(objects.get(key)).toBe(oldBody);
      expect(writes.some(({ key }) => key === "data/manifest.json")).toBe(false);
    },
  );

  it.each(["learners", "breeding"] as const)(
    "does not publish the manifest when %s upload fails",
    async (prefix) => {
      const directories = await build(A);
      const { store, writes } = bucket();
      store.put.mockImplementation(async (key, _body, contentType) => {
        if (key.startsWith(`${prefix}/`)) throw new Error("derived upload failed");
        writes.push({ key, contentType });
      });
      await expect(sync(store, directories)).rejects.toThrow("derived upload failed");
      expect(writes.some(({ key }) => key === "data/manifest.json")).toBe(false);
    },
  );

  it.each(
    (["learners", "breeding"] as const).flatMap((prefix) =>
      ["085.json", "0.json", "85.js", "extra/85.json"].map((name) => ({ prefix, name })),
    ),
  )("rejects invalid $prefix upload paths: $name", async ({ prefix, name }) => {
    const directories = await build(A);
    const path = join(directories[prefix], A, name);
    if (name.includes("/")) await mkdir(join(directories[prefix], A, "extra"));
    await writeFile(path, "{}");
    const { store, writes } = bucket();
    await expect(sync(store, directories)).rejects.toThrow("Invalid immutable derived asset");
    expect(writes).toEqual([]);
  });
});

describe("private build archive and browser downloads", () => {
  it("restores verified sources only in CI and repairs local browser files from the same revision", async () => {
    const directories = await build(A);
    const { store } = bucket();
    await sync(store, directories);
    const dataDir = join(directories.data, "..", "restore");
    store.get.mockClear();
    expect(await dataPull(store, { dataDir, sourcesOnly: true })).toBe("site");
    const dir = join(dataDir, "revisions", A);
    expect(await readFile(join(dir, "pokemon/1.json"), "utf8")).toEqual(bodies["pokemon/1.json"]);
    expect(await readFile(join(dir, "references.json"), "utf8")).toEqual(bodies["references.json"]);
    expect(store.get.mock.calls.flat().filter((key) => key.includes("data/revisions/"))).toEqual(
      [],
    );
    await writeFile(join(dir, "games.json"), "corrupt");
    await mkdir(join(dir, "details"));
    await writeFile(join(dir, "details/1.json"), bodies["details/1.json"]);
    await dataPull(store, { dataDir, reuseLocal: true });
    expect(store.get).not.toHaveBeenCalledWith(`data/revisions/${A}/details/1.json`);
    expect(await readFile(join(dir, "games.json"), "utf8")).toBe('["red"]');
    expect(await readFile(join(dir, "encounters/1/1.json"), "utf8")).toBe(
      bodies["encounters/1/1.json"],
    );
    expect(JSON.parse(await readFile(join(dataDir, "manifest.json"), "utf8"))).toEqual(
      first.manifest,
    );
  });

  it("rejects archive corruption before replacing a local working manifest", async () => {
    const directories = await build(A);
    const { store, objects } = bucket();
    await sync(store, directories);
    const key = [...objects.keys()].find((path) => path.endsWith(".jsonl.gz"))!;
    objects.set(key, Buffer.from("incomplete"));
    const dataDir = (await build(B)).data;
    await expect(dataPull(store, { dataDir })).rejects.toThrow("archive checksum");
    expect(JSON.parse(await readFile(join(dataDir, "manifest.json"), "utf8"))).toEqual(
      second.manifest,
    );
  });

  it("bootstraps an older publication from source objects without downloading browser data", async () => {
    const { store, objects } = bucket();
    const manifest = { ...first.manifest, schemaVersion: 3 };
    objects.set("data/manifest.json", Buffer.from(JSON.stringify(manifest)));
    for (const file of ["references.json", "pokemon/1.json"] as const) {
      objects.set(`data/revisions/${A}/${file}`, Buffer.from(bodies[file]));
    }
    const dataDir = (await build(B)).data;
    expect(await dataPull(store, { dataDir, sourcesOnly: true })).toBe("projections");
    expect(await readFile(join(dataDir, manifest.files.references.path), "utf8")).toBe(
      bodies["references.json"],
    );
    expect(store.get).not.toHaveBeenCalledWith(`data/revisions/${A}/games.json`);
  });

  it("does not commit a marker or pointer for a truncated encounter shard", async () => {
    const directories = await build(A);
    const { store, objects } = bucket();
    await writeFile(join(directories.data, first.manifest.files.encounters[1][1].path), "{}");
    await expect(sync(store, directories)).rejects.toThrow("manifest");
    expect(objects.has("data/manifest.json")).toBe(false);
    expect(objects.has(`state/releases/${A}/ready.json`)).toBe(false);
  });
});

describe("static asset response headers", () => {
  it.each(["learners", "breeding", "move-previews"])(
    "gives current static %s assets immutable cache policy",
    async (prefix) => {
      const headers = await readFile(new URL("../static/_headers", import.meta.url), "utf8");
      expect(headers).toMatch(
        new RegExp(`/${prefix}/\\*\\r?\\n\\s+Cache-Control: public, max-age=31536000, immutable`),
      );
    },
  );

  it("rejects same-size breeding content changes instead of silently keeping stale data", async () => {
    const directories = await build(A);
    const { store, objects, writes } = bucket();
    const key = `breeding/${A}/1.json`;
    const oldBody = new TextEncoder().encode('{"speciesId":2}');
    objects.set(key, oldBody);
    await expect(sync(store, directories)).rejects.toThrow("refusing to overwrite");
    expect(objects.get(key)).toBe(oldBody);
    expect(writes.some(({ key }) => key === "data/manifest.json")).toBe(false);
  });
});

describe("dataset revision retention", () => {
  const C = "c".repeat(64);
  const D = "d".repeat(64);
  const E = "e".repeat(64);
  const revisionKeys = (id: string) => [
    `data/revisions/${id}/games.json`,
    `data/revisions/${id}/pokemon/1.json`,
    `data/revisions/${id}/pokemon/2.json`,
    `learners/${id}/85.json`,
    `breeding/${id}/1.json`,
    `move-previews/${id}/en/25.json`,
    `state/releases/${id}/archive.jsonl.gz`,
  ];

  function retentionStore() {
    const { store, objects } = bucket();
    const timestamps = new Map<string, Date>();
    const putJson = (key: string, value: unknown) =>
      store.put(key, new TextEncoder().encode(JSON.stringify(value)), "application/json");
    const seedRevision = async (id: string, day: number, legacy = false) => {
      for (const key of revisionKeys(id)) {
        const objectKey = legacy ? key.replace(/\/games\.json$/, "/references.json") : key;
        await putJson(objectKey, {});
        timestamps.set(objectKey, new Date(Date.UTC(2026, 10, day)));
      }
    };

    return {
      objects,
      seedRevision,
      publish: (id: string) => putJson("data/manifest.json", { datasetRevision: id }),
      putJson,
      store: {
        ...store,
        uploaded: async (key: string) =>
          timestamps.get(key) ?? (objects.has(key) ? new Date(0) : null),
        list: async ({
          prefix,
          delimiter,
          cursor,
        }: {
          prefix: string;
          delimiter?: string;
          cursor?: string;
        }) => {
          const entries = new Set<string>();
          for (const key of objects.keys()) {
            if (!key.startsWith(prefix)) continue;
            const end = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
            entries.add(end === -1 ? key : key.slice(0, end + 1));
          }
          const sorted = [...entries].sort();
          const offset = Number(cursor ?? 0);
          const next = offset + 2;
          const page = sorted.slice(offset, next);
          const result = {
            objects: page
              .filter((key) => !key.endsWith("/"))
              .map((key) => ({ key, size: objects.get(key)!.length })),
            delimitedPrefixes: page.filter((key) => key.endsWith("/")),
          };
          return next < sorted.length
            ? { ...result, truncated: true as const, cursor: String(next) }
            : { ...result, truncated: false as const };
        },
        delete: async (keys: string[]) => {
          for (const key of keys) objects.delete(key);
        },
      },
    };
  }

  it("rebuilds missing move previews from the verified private archive", async () => {
    const { store, objects } = retentionStore();
    await sync(store, await build(A));
    const key = `move-previews/${A}/ja/25.json`;
    objects.delete(key);
    await verifyRetention(store);
    expect(new TextDecoder().decode(objects.get(key))).toBe("{}");
    objects.delete(`data/revisions/${A}/encounters/1/1.json`);
    await expect(verifyRetention(store)).rejects.toThrow("encounters/1/1.json is missing");
  });

  it("repairs missing learner and breeding files where the retained sources support them", async () => {
    const { store, objects, putJson } = retentionStore();
    const referencePath = (id: string) => `revisions/${id}/references.json`;
    const speciesPath = (id: string) => `revisions/${id}/pokemon/1.json`;
    for (const revision of [A, B]) {
      await putJson(`data/${referencePath(revision)}`, {
        moves: [
          { id: 85, flavorTexts: [{ languageId: 9, versionGroupId: 1, text: "May paralyze." }] },
        ],
        learnMethods: [{ identifier: "egg", id: 2 }],
        versionGroups: [{ id: 1 }],
        ...(revision === A ? { eggGroups: [{ id: 1 }] } : {}),
      });
      await putJson(`data/${speciesPath(revision)}`, {
        id: 1,
        identifier: "bulbasaur",
        generationId: 1,
        names: [],
        ...(revision === A ? { eggGroupIds: [1], genderRate: 1, isBaby: false } : {}),
        varieties: [
          {
            id: 1,
            identifier: "bulbasaur",
            isDefault: true,
            names: [],
            forms: [],
            learnsets: [{ moveId: 85, versionGroupId: 25, learnMethodId: 1, level: 9 }],
          },
        ],
      });
    }
    await putJson("data/manifest.json", {
      datasetRevision: A,
      files: {
        references: { path: referencePath(A), sha256: "unused" },
        pokemon: { 1: { path: speciesPath(A), sha256: "unused" } },
      },
    });

    await verifyRetention(store);

    const read = (key: string): unknown => JSON.parse(new TextDecoder().decode(objects.get(key)));
    for (const revision of [A, B]) {
      expect(read(`move-previews/${revision}/fr/1.json`)).toMatchObject({
        85: { text: "May paralyze.", fallback: true },
      });
      expect(read(`learners/${revision}/85.json`)).toEqual({
        moveId: 85,
        pokemon: [[1, 1, null, 1, null]],
        groups: { 25: [[0, 1, 9]] },
      });
    }
    expect(read(`breeding/${A}/1.json`)).toMatchObject({ speciesId: 1, moves: [] });
    expect(objects.has(`breeding/${B}/1.json`)).toBe(false);
    expect(read(`data/revisions/${A}/rollback-files.json`)).toEqual(read("data/manifest.json"));
  });

  it("keeps the live revision and two newer legacy uploads, across listing pages", async () => {
    const { store, objects, seedRevision, publish } = retentionStore();
    await seedRevision(A, 2, true);
    await seedRevision(B, 4);
    await seedRevision(C, 1);
    await seedRevision(D, 3);
    await publish(C);
    for (const key of [`_app/immutable/${A}.js`, "state/state.tar.gz", "learners/misc.json"])
      await store.put(key, new Uint8Array(), "application/octet-stream");

    await pruneRevisions(store, C);

    expect([...objects.keys()].sort()).toEqual(
      [
        ...[B, C, D].flatMap(revisionKeys),
        `_app/immutable/${A}.js`,
        "state/state.tar.gz",
        "state/deployed-revisions.json",
        "data/manifest.json",
        "learners/misc.json",
      ].sort(),
    );
  });

  it("retains distinct successful revisions, not abandoned uploads or repeat deploys", async () => {
    const { store, objects, seedRevision, publish } = retentionStore();
    for (const [day, id] of [A, B, C].entries()) await seedRevision(id, day + 1);
    await publish(C);
    await pruneRevisions(store, C);
    await seedRevision(D, 4);
    await publish(D); // Assets were published, but this build did not go live.
    await seedRevision(E, 5);
    await publish(E);
    await pruneRevisions(store, E);
    await pruneRevisions(store, E);

    expect([...objects.keys()].filter((key) => key.includes("/revisions/")).sort()).toEqual(
      [B, C, E]
        .flatMap(revisionKeys)
        .filter((key) => key.includes("/revisions/"))
        .sort(),
    );
    expect(objects.has(`learners/${D}/85.json`)).toBe(false);
    expect(objects.has(`move-previews/${D}/en/25.json`)).toBe(false);
    expect(objects.has(`state/releases/${D}/archive.jsonl.gz`)).toBe(false);
  });

  it("refuses to delete anything if the bucket manifest moved to a different revision", async () => {
    const { store, objects, seedRevision, publish } = retentionStore();
    for (const [day, id] of [A, B, C, D].entries()) await seedRevision(id, day + 1);
    await publish(D);
    const before = [...objects.keys()];

    await expect(pruneRevisions(store, C)).rejects.toThrow("does not match the deployed");
    expect([...objects.keys()]).toEqual(before);
  });
});

describe("withRetry", () => {
  it("retries transient failures and returns the eventual result", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("get: Unspecified error (0)"))
      .mockResolvedValueOnce("ok");
    await expect(withRetry("get key", run, 3, 0)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("rethrows the last error once attempts are exhausted", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("boom"));
    await expect(withRetry("get key", run, 3, 0)).rejects.toThrow("boom");
    expect(run).toHaveBeenCalledTimes(3);
  });
});
