import { execFileSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SITE_ORIGIN } from "../src/lib/site.ts";

const website = new URL("../", import.meta.url);
const wrangler = fileURLToPath(new URL("../../node_modules/wrangler/bin/wrangler.js", website));
const worker = "pokemouille-site";
const hostname = new URL(SITE_ORIGIN).hostname;

interface Domain {
  hostname: string;
  service: string;
  environment: string;
  enabled: boolean;
}

interface Deployments {
  deployments: { versions: { version_id: string; percentage: number }[] }[];
}

function deploy(config: string, output?: string) {
  execFileSync(
    process.execPath,
    [wrangler, "deploy", "--config", fileURLToPath(new URL(config, website))],
    {
      stdio: "inherit",
      env: output ? { ...process.env, WRANGLER_OUTPUT_FILE_PATH: output } : process.env,
    },
  );
}

function publishSite(publish: typeof deploy): string {
  // Wrangler appends JSON lines. Never accept a receipt left by an earlier release.
  using dir = mkdtempDisposableSync(join(tmpdir(), "pokemouille-deploy-"));
  const output = join(dir.path, "wrangler.jsonl");
  publish("wrangler.jsonc", output);
  const receipts = readFileSync(output, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line))
    .filter((entry) => entry.type === "deploy");
  const [receipt] = receipts;
  if (
    receipts.length !== 1 ||
    receipt.worker_name !== worker ||
    typeof receipt.version_id !== "string" ||
    !receipt.version_id
  ) {
    throw new Error(`Expected one Wrangler deployment receipt for ${worker}`);
  }
  return receipt.version_id;
}

export async function deploySite(publish: typeof deploy, request = fetch) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) {
    throw new Error("Deployments require CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN");
  }
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}/workers`;
  async function get<T>(path: string, signal: AbortSignal): Promise<T | undefined> {
    const response = await request(`${api}/${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "manual",
      signal,
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      if (response.status === 404 || response.status >= 500) return;
      throw new Error(`Cloudflare verification failed for ${path} (HTTP ${response.status})`);
    }
    const body = (await response.json()) as { success: boolean; result: T };
    if (body.success !== true || body.result == null) {
      throw new Error(`Cloudflare verification failed for ${path}`);
    }
    return body.result;
  }

  // Bot protection can challenge public requests from CI. Check the actual routing
  // and deployment instead, allowing time for both API views to converge.
  const version = publishSite(publish);
  const deadline = Date.now() + 60_000;
  let reason = "deadline exceeded";
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const signal = AbortSignal.timeout(remaining);
    const [domains, rollout] = await Promise.all([
      get<Domain[]>(`domains?hostname=${hostname}`, signal),
      get<Deployments>(`scripts/${worker}/deployments`, signal),
    ]);
    // Cloudflare lists the active deployment first, followed by rollback history.
    const versions = rollout?.deployments[0]?.versions;
    const domain = domains?.find((entry) => entry.hostname === hostname);
    if (Date.now() >= deadline) {
      reason = "deadline exceeded";
      break;
    }
    if (!domains || !rollout) {
      reason = "Cloudflare routing or deployment metadata unavailable";
    } else if (
      domain?.enabled !== true ||
      domain.service !== worker ||
      domain.environment !== "production"
    ) {
      reason = `${hostname} is not enabled on ${worker}`;
    } else if (
      versions?.length !== 1 ||
      versions[0].version_id !== version ||
      versions[0].percentage !== 100
    ) {
      reason = `${worker} is not serving 100% of traffic on version ${version}`;
    } else {
      publish("wrangler.redirect.jsonc");
      return;
    }
    const delay = Math.min(2_000, deadline - Date.now());
    if (delay <= 0) break;
    const pause = Promise.withResolvers<void>();
    setTimeout(pause.resolve, delay);
    await pause.promise;
  }
  throw new Error(
    `Canonical deployment check failed (${reason}). Leaving the legacy Worker unchanged.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await deploySite(deploy);
}
