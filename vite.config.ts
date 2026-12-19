import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    // Do not fingerprint or archive SvelteKit's prerender tree as package-script output.
    cache: { scripts: false, tasks: true },
    tasks: {
      "data:refresh": {
        command:
          "node tools/data/src/cli.ts refresh --state-dir .data/state --out-dir .data/dataset",
        cache: false,
      },
      "data:status": {
        command:
          "node tools/data/src/cli.ts status --state-dir .data/state --out-dir .data/dataset",
        cache: false,
      },
      "data:publish": {
        command:
          "node tools/data/src/cli.ts publish --state-dir .data/state --out-dir .data/dataset",
        cache: false,
      },
      "data:republish": {
        command: "node tools/data/src/cli.ts republish --out-dir .data/dataset",
        cache: false,
      },
      "data:schema": {
        command: "node tools/data/src/cli.ts schema --state-dir .data/state",
        cache: false,
      },
      "data:codegen": {
        command: "node node_modules/@graphql-codegen/cli/cjs/bin.js --config tools/data/codegen.ts",
        cache: false,
      },
      "sprites:item-icons": {
        command:
          "node tools/sprites/src/item-icons.ts --source tools/sprites/item-icons --sheet apps/website/src/lib/assets/item-icons.png --map apps/website/src/lib/data/item-icons.ts",
        cache: false,
      },
      // Local Workers preview of apps/website/build; seed its bucket with `r2.ts sync --local`.
      "cf:dev": {
        command:
          "node node_modules/wrangler/bin/wrangler.js dev --config apps/website/wrangler.jsonc",
        cache: false,
      },
      "cf:deploy": {
        command: "node apps/website/scripts/deploy.ts",
        cache: false,
      },
    },
  },
});
