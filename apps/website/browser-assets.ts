import type { DatasetManifest } from "../../packages/pokemon-data/src/types.ts";

// Manifest paths are relative to /data/. Only schema 4's browser projections are public.
const BROWSER_ASSET =
  /^revisions\/[a-f0-9]{64}\/(?:games|pokemon-references|search\/(?:references\/)?(?:en|fr|ja)|(?:abilities|details|evolution)\/[1-9]\d*|encounters\/[1-9]\d*\/[1-9]\d*)\.json$/;

export function isBrowserAsset(path: string): boolean {
  return BROWSER_ASSET.test(path);
}

export function publicManifest(manifest: DatasetManifest) {
  const { pokemon: _pokemon, references: _references, ...files } = manifest.files;
  return { ...manifest, files };
}
