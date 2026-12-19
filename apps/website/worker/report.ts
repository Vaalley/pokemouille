export async function readReport(
  request: Request,
  origin: string,
  kind: "metric" | "csp",
): Promise<unknown> {
  const { headers, body } = request;
  const site = headers.get("sec-fetch-site");
  const sender = headers.get("origin");
  const type = headers.get("content-type");
  if (
    request.method !== "POST" ||
    !body ||
    headers.get("dnt") === "1" ||
    headers.get("sec-gpc") === "1" ||
    (site !== null && site !== "same-origin")
  ) {
    return;
  }
  if (kind === "csp") {
    // Browser-generated CSP reports may omit Origin. Require positive Fetch Metadata
    // in that case, and check the reported document's origin separately.
    if (sender === null ? site !== "same-origin" : sender !== origin) return;
    if (!type || !/^application\/csp-report(?:;\s*charset=utf-8)?$/i.test(type)) return;
  } else if (sender !== origin || type !== "application/json") {
    return;
  }

  const maxBytes = kind === "csp" ? 8192 : 128;
  const length = headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return;

  // Neither chunked requests nor a false Content-Length may bypass the cap.
  const bytes = new Uint8Array(length === null ? maxBytes : Number(length));
  let size = 0;
  try {
    for await (const chunk of body) {
      if (size + chunk.byteLength > bytes.length) return;
      bytes.set(chunk, size);
      size += chunk.byteLength;
    }
    if (length !== null && size !== bytes.length) return;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    return JSON.parse(text);
  } catch {
    // Invalid JSON, invalid UTF-8 or an interrupted upload. Never log the input.
    return;
  }
}

export function reportResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
