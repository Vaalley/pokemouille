import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite-plus";
import { createSitemap } from "./scripts/sitemap.ts";
import { datasetServer } from "./scripts/dataset-server.ts";

const dataDir = fileURLToPath(new URL("../../.data/dataset/", import.meta.url));
if (existsSync(new URL("./static/data/", import.meta.url))) {
  throw new Error(
    "Move apps/website/static/data outside static/ to .data/dataset before building.",
  );
}

// The browser loads the dataset revision these pages are prerendered from, so it needs no
// runtime manifest request. Restart the dev server after publishing a new revision.
function datasetRevision(): string | undefined {
  let source: string;
  try {
    source = readFileSync(join(dataDir, "manifest.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const { datasetRevision: revision, schemaVersion } = JSON.parse(source) as {
    datasetRevision?: unknown;
    schemaVersion?: unknown;
  };
  if (schemaVersion !== 4)
    throw new Error(
      ".data/dataset/manifest.json requires schema version 4; republish the schema-3 snapshot or refresh the dataset",
    );
  if (typeof revision !== "string")
    throw new Error(".data/dataset/manifest.json has no datasetRevision");
  return revision;
}
const revision = datasetRevision();
const outputDirectory = "build";
const staticAdapter = adapter({ pages: outputDirectory, strict: true });

export default defineConfig({
  define: revision ? { "import.meta.env.DATASET_REVISION": JSON.stringify(revision) } : {},
  build: {
    // Even small font subsets must load from this origin under font-src 'self'.
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  plugins: [
    datasetServer(dataDir),
    sveltekit({
      // Every localized species route is enumerated; no SPA fallback may hide a missing page.
      adapter: {
        ...staticAdapter,
        async adapt(builder) {
          await staticAdapter.adapt(builder);
          const fonts = ["@fontsource-variable/inter", "@fontsource/pixelify-sans"];
          writeFileSync(
            `${outputDirectory}/font-licenses.txt`,
            fonts
              .map(
                (font) =>
                  `${font}\n${readFileSync(new URL(import.meta.resolve(`${font}/LICENSE`)), "utf8")}`,
              )
              .join("\n"),
          );
          writeFileSync(
            `${outputDirectory}/sitemap.xml`,
            createSitemap(builder.prerendered.pages.keys()),
          );
        },
      },
      prerender: { handleHttpError: "fail", handleMissingId: "fail" },
    }),
  ],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        ".dev.vars",
        ".dev.vars.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        ".yarnrc.yml",
        "**/.git/**",
        "**/.data/**",
      ],
    },
    watch: {
      // adapter-static writes thousands of page directories here, outside Vite's outDir.
      // Watching a previous build stalls Windows development startup on filesystem work.
      ignored: ["**/build/**", "**/.data/**"],
    },
  },
});
