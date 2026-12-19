import { S3Client } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { openRemoteBucket, remoteBucket } from "./r2-remote.ts";
import { sha256 } from "./release.ts";

afterEach(() => vi.unstubAllEnvs());

it("does not fall back to deployment or ambient credentials when storage keys are absent", () => {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0".repeat(32));
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
  expect(() => openRemoteBucket("site")).toThrow("R2_SECRET_ACCESS_KEY");
});

it("round-trips archive metadata and bytes, rejects partial deletes, and distinguishes missing from denied", async () => {
  const archive = Buffer.from([0, 0x80, 0xff, 10]);
  const legacy = createHash("md5").update(archive).digest("hex");
  let stored: Buffer | undefined;
  let metadata: string | undefined;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost");
    if (url.pathname === "/site/denied") {
      res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
    } else if (url.searchParams.has("delete")) {
      res.end(
        "<DeleteResult><Error><Key>old</Key><Code>AccessDenied</Code></Error></DeleteResult>",
      );
    } else if (url.searchParams.has("list-type")) {
      res.end(
        url.searchParams.get("continuation-token") === "next"
          ? "<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>state/file.gz</Key><Size>4</Size></Contents></ListBucketResult>"
          : "<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken><CommonPrefixes><Prefix>state/releases/</Prefix></CommonPrefixes></ListBucketResult>",
      );
    } else if (url.pathname !== "/site/state/file.gz") {
      res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
    } else if (req.method === "PUT") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      stored = Buffer.concat(chunks);
      metadata = req.headers["x-amz-meta-sha256"]?.toString();
      const valid =
        req.headers["content-md5"] === createHash("md5").update(stored).digest("base64");
      res.writeHead(valid ? 200 : 400).end();
    } else {
      res.setHeader("content-length", archive.byteLength);
      res.setHeader("last-modified", "Tue, 01 Dec 2026 10:00:00 GMT");
      res.setHeader("etag", `"${legacy}"`);
      if (metadata) res.setHeader("x-amz-meta-sha256", metadata);
      res.end(stored);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  const client = new S3Client({
    region: "auto",
    endpoint: `http://127.0.0.1:${address.port}`,
    forcePathStyle: true,
    credentials: { accessKeyId: "local-test", secretAccessKey: "local-test" },
    maxAttempts: 1,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  try {
    const bucket = remoteBucket(client, "site");
    const key = "state/file.gz";
    const initial = await bucket.head(key);
    expect(Buffer.from(initial!.checksums.md5!).toString("hex")).toBe(legacy);
    expect(initial?.checksums.sha256).toBeUndefined();
    await bucket.put(key, archive, {
      httpMetadata: { contentType: "application/gzip" },
      sha256: sha256(archive),
    });
    const restored = await bucket.head(key);
    expect(Buffer.from(restored!.checksums.sha256!).toString("hex")).toBe(sha256(archive));
    expect(await bucket.get(key)).toEqual(new Uint8Array(archive));
    expect(await bucket.get("missing")).toBeNull();
    expect(await bucket.head("missing")).toBeNull();
    await expect(bucket.get("denied")).rejects.toMatchObject({
      $metadata: { httpStatusCode: 403 },
    });
    await expect(bucket.head("denied")).rejects.toMatchObject({
      $metadata: { httpStatusCode: 403 },
    });
    const page = await bucket.list({ prefix: "state/", delimiter: "/" });
    expect(page).toMatchObject({
      truncated: true,
      delimitedPrefixes: ["state/releases/"],
      cursor: "next",
    });
    if (!page.truncated) throw new Error("Expected a second page");
    expect(await bucket.list({ prefix: "state/", cursor: page.cursor })).toMatchObject({
      truncated: false,
      objects: [{ key, size: 4 }],
    });
    await expect(bucket.delete(["old"])).rejects.toThrow("failed to delete 1");
  } finally {
    client.destroy();
    server.close();
    server.closeAllConnections();
  }
});
