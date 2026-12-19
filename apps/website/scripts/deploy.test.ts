import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { deploySite } from "./deploy.ts";

const version = '{"version":"new"}';
const site = "wrangler.jsonc";
const redirect = "wrangler.redirect.jsonc";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function release(request: typeof fetch) {
  const deployed: string[] = [];
  const done = deploySite(version, (config) => deployed.push(config), request);
  return { deployed, done };
}

it("switches the legacy Worker immediately when the canonical build is live", async () => {
  const { deployed, done } = release(async () => new Response(version));
  await done;
  expect(deployed).toEqual([site, redirect]);
});

it("leaves the old Worker in place while the route and build propagate", async () => {
  const statuses = [404, 503];
  let visible = false;
  const { deployed, done } = release(async () => {
    const status = statuses.shift();
    if (status) return new Response(null, { status });
    return new Response(visible ? version : '{"version":"old"}');
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(deployed).toEqual([site]);
  visible = true;
  await vi.advanceTimersByTimeAsync(30_000);
  await done;
  expect(deployed).toEqual([site, redirect]);
});

it("stops after one minute without accepting a near match", async () => {
  const { deployed, done } = release(async () => new Response(version + "\n"));
  const failure = expect(done).rejects.toThrow("version mismatch");
  await vi.advanceTimersByTimeAsync(60_000);
  await failure;
  expect(deployed).toEqual([site]);
});

it("rejects a matching response that finishes after the deadline", async () => {
  const { deployed, done } = release(async () => {
    vi.advanceTimersByTime(60_001);
    return new Response(version);
  });
  await expect(done).rejects.toThrow("deadline exceeded");
  expect(deployed).toEqual([site]);
});

it.each([308, 403])(
  "does not switch Workers on HTTP %i, even with matching bytes",
  async (status) => {
    const { deployed, done } = release(async (_, init) => {
      if (status === 308 && init?.redirect !== "manual") return new Response(version);
      return new Response(version, { status, headers: { Location: "https://example.com/" } });
    });
    await expect(done).rejects.toThrow(`HTTP ${status}`);
    expect(deployed).toEqual([site]);
  },
);
