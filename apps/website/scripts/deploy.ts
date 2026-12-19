import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SITE_ORIGIN } from "../src/lib/site.ts";

const website = new URL("../", import.meta.url);
const wrangler = fileURLToPath(new URL("../../node_modules/wrangler/bin/wrangler.js", website));
function deploy(config: string) {
  execFileSync(
    process.execPath,
    [wrangler, "deploy", "--config", fileURLToPath(new URL(config, website))],
    { stdio: "inherit" },
  );
}

export async function deploySite(
  version: string,
  publish: (config: string) => void,
  request = fetch,
) {
  publish("wrangler.jsonc");

  // Wrangler can finish before the new route and assets reach the checking edge.
  const deadline = Date.now() + 60_000;
  let reason = "version mismatch";
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const response = await request(`${SITE_ORIGIN}/_app/version.json`, {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(remaining),
    });
    if (response.status === 200) {
      if ((await response.text()) === version) {
        if (Date.now() >= deadline) {
          reason = "deadline exceeded";
          break;
        }
        publish("wrangler.redirect.jsonc");
        return;
      }
      reason = "version mismatch";
    } else {
      await response.body?.cancel();
      reason = `HTTP ${response.status}`;
      if (response.status !== 404 && response.status < 500) break;
    }
    const delay = Math.min(2_000, deadline - Date.now());
    if (delay <= 0) break;
    const pause = Promise.withResolvers<void>();
    setTimeout(pause.resolve, delay);
    await pause.promise;
  }
  throw new Error(
    `Canonical version check failed (${reason}). Leaving the legacy Worker unchanged.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const version = await readFile(new URL("build/_app/version.json", website), "utf8");
  await deploySite(version, deploy);
}
