import { writeFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { deploySite } from "./deploy.ts";

const site = "wrangler.jsonc";
const redirect = "wrangler.redirect.jsonc";
const account = "a".repeat(32);
const api = `https://api.cloudflare.com/client/v4/accounts/${account}/workers`;
const domainsUrl = `${api}/domains?hostname=pokemouille.app`;
const domain = {
  hostname: "pokemouille.app",
  service: "pokemouille-site",
  environment: "production",
  enabled: true,
};
const current = { version_id: "new", percentage: 100 };
const previous = { version_id: "old", percentage: 100 };
const receipt = {
  type: "deploy",
  version: 1,
  worker_name: domain.service,
  version_id: current.version_id,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", account);
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "test-token");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function release(request: typeof fetch, records: unknown[] = [{ type: "build" }, receipt]) {
  const deployed: string[] = [];
  const done = deploySite((config, output) => {
    deployed.push(config);
    if (output)
      writeFileSync(output, records.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  }, request);
  return { deployed, done };
}

function cloudflare(domains = [domain], versions = [current]): typeof fetch {
  return async (url, init) => {
    if (new Headers(init?.headers).get("Authorization") !== "Bearer test-token") {
      return new Response(null, { status: 401 });
    }
    if (url === domainsUrl) {
      return Response.json({ success: true, result: domains });
    }
    if (url === `${api}/scripts/pokemouille-site/deployments`) {
      return Response.json({
        success: true,
        result: { deployments: [{ versions }, { versions: [current] }] },
      });
    }
    throw new Error("Unexpected request outside the deployment API");
  };
}

it("switches the legacy Worker immediately when the deployed version owns all traffic", async () => {
  const { deployed, done } = release(cloudflare());
  await done;
  expect(deployed).toEqual([site, redirect]);
});

it("waits for the route and active deployment to converge without republishing the site", async () => {
  const start = Date.now();
  const stale = cloudflare([], [previous]);
  const active = cloudflare();
  let visible = false;
  const { deployed, done } = release(async (url, init) => {
    if (Date.now() === start) return new Response(null, { status: 503 });
    return (visible ? active : stale)(url, init);
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(deployed).toEqual([site]);
  visible = true;
  await vi.advanceTimersByTimeAsync(30_000);
  await done;
  expect(deployed).toEqual([site, redirect]);
});

it.each([
  { name: "wrong hostname", domains: [{ ...domain, hostname: "other.example" }] },
  { name: "wrong Worker", domains: [{ ...domain, service: "pokemouille" }] },
  { name: "preview environment", domains: [{ ...domain, environment: "preview" }] },
  { name: "disabled domain", domains: [{ ...domain, enabled: false }] },
  { name: "matching version only in rollback history", versions: [previous] },
  { name: "partial rollout", versions: [{ ...current, percentage: 90 }] },
  { name: "split traffic", versions: [current, previous].map((v) => ({ ...v, percentage: 50 })) },
])("stops after one minute on $name", async ({ domains, versions }) => {
  const { deployed, done } = release(cloudflare(domains, versions));
  const failure = expect(done).rejects.toThrow("legacy Worker unchanged");
  await vi.advanceTimersByTimeAsync(60_000);
  await failure;
  expect(deployed).toEqual([site]);
});

it("rejects a matching deployment that arrives after the deadline", async () => {
  const { deployed, done } = release(async (url, init) => {
    vi.advanceTimersByTime(60_001);
    return cloudflare()(url, init);
  });
  await expect(done).rejects.toThrow("deadline exceeded");
  expect(deployed).toEqual([site]);
});

it.each([308, 403])("fails closed on HTTP %i without following redirects", async (status) => {
  const { deployed, done } = release(async (url, init) => {
    if (status === 308 && init?.redirect !== "manual") return cloudflare()(url, init);
    return new Response(null, { status, headers: { Location: "https://example.com/" } });
  });
  await expect(done).rejects.toThrow(`HTTP ${status}`);
  expect(deployed).toEqual([site]);
});

it("rejects a failed API envelope even when the included data matches", async () => {
  const { deployed, done } = release(async (url, init) => {
    if (url === domainsUrl) return Response.json({ success: false, result: [domain] });
    return cloudflare()(url, init);
  });
  await expect(done).rejects.toThrow("verification failed");
  expect(deployed).toEqual([site]);
});

it.each([
  { name: "wrong Worker", records: [{ ...receipt, worker_name: "pokemouille" }] },
  { name: "missing version", records: [{ ...receipt, version_id: null }] },
  { name: "ambiguous deployment", records: [receipt, receipt] },
])("rejects a Wrangler receipt with $name", async ({ records }) => {
  const { deployed, done } = release(cloudflare(), records);
  await expect(done).rejects.toThrow("Wrangler deployment receipt");
  expect(deployed).toEqual([site]);
});

it("does not start a deployment without verification credentials", async () => {
  vi.stubEnv("CLOUDFLARE_API_TOKEN", undefined);
  const { deployed, done } = release(cloudflare());
  await expect(done).rejects.toThrow("CLOUDFLARE_API_TOKEN");
  expect(deployed).toEqual([]);
});
