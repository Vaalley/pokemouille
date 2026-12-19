import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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

const version = await readFile(new URL("build/_app/version.json", website), "utf8");
deploy("wrangler.jsonc");
// Never replace the old site until the new Worker owns the canonical hostname.
const response = await fetch(`${SITE_ORIGIN}/_app/version.json`, {
  cache: "no-store",
  redirect: "error",
});
if (!response.ok || (await response.text()) !== version) {
  throw new Error(
    "Canonical site does not serve this build yet. Leaving the legacy Worker unchanged.",
  );
}
deploy("wrangler.redirect.jsonc");
