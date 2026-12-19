import { createHash } from "node:crypto";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import type { Bucket } from "./r2.ts";

/** No Wrangler session, ambient AWS profile or deployment token is used for transfers. */
export function openRemoteBucket(bucket: string | undefined) {
  const {
    CLOUDFLARE_ACCOUNT_ID: account,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (!bucket) throw new Error("Missing DATA bucket in wrangler.jsonc");
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Remote transfers require CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY",
    );
  }
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 1, // The caller owns retry accounting for both local and remote stores.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { env: { DATA: remoteBucket(client, bucket) }, dispose: async () => client.destroy() };
}

/** Adapt R2's S3 API to the same storage operations used by Wrangler's local emulator. */
export function remoteBucket(client: S3Client, bucket: string): Bucket {
  return {
    async head(Key) {
      try {
        const object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key }));
        if (object.ContentLength === undefined || !object.LastModified)
          throw new Error(`Missing R2 metadata: ${Key}`);
        const checksum = object.Metadata?.sha256;
        if (checksum !== undefined && !/^[a-f0-9]{64}$/.test(checksum))
          throw new Error(`Invalid R2 checksum: ${Key}`);
        // Pre-migration archives were single-part puts. A multipart ETag is not a digest.
        const legacy = /^"([a-f0-9]{32})"$/i.exec(object.ETag ?? "");
        return {
          size: object.ContentLength,
          uploaded: object.LastModified,
          checksums: {
            sha256: checksum ? Uint8Array.from(Buffer.from(checksum, "hex")).buffer : undefined,
            md5: legacy ? Uint8Array.from(Buffer.from(legacy[1], "hex")).buffer : undefined,
          },
        };
      } catch (error) {
        if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404)
          return null;
        throw error;
      }
    },
    async get(Key) {
      try {
        const { Body } = await client.send(new GetObjectCommand({ Bucket: bucket, Key }));
        if (!Body) throw new Error(`No R2 response body: ${Key}`);
        return Body.transformToByteArray();
      } catch (error) {
        if (error instanceof S3ServiceException && error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    async put(Key, Body, { httpMetadata, sha256 }) {
      // R2 validates Content-MD5 during transport. Retain the SHA-256 for future HEAD checks.
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body,
          ContentType: httpMetadata.contentType,
          ContentMD5: createHash("md5").update(Body).digest("base64"),
          Metadata: sha256 ? { sha256 } : undefined,
        }),
      );
    },
    async list({ prefix, delimiter, cursor }) {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          Delimiter: delimiter,
          ContinuationToken: cursor,
        }),
      );
      const objects = (page.Contents ?? []).map(({ Key, Size }) => ({ key: Key!, size: Size! }));
      const delimitedPrefixes = (page.CommonPrefixes ?? []).map(({ Prefix }) => Prefix!);
      if (!page.IsTruncated) return { objects, delimitedPrefixes, truncated: false };
      if (!page.NextContinuationToken)
        throw new Error(`Missing continuation token listing ${prefix}`);
      return { objects, delimitedPrefixes, truncated: true, cursor: page.NextContinuationToken };
    },
    async delete(keys) {
      const result = await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      if (result.Errors?.length)
        throw new Error(`R2 failed to delete ${result.Errors.length} retained objects`);
    },
  };
}
