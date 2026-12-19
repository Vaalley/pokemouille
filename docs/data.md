# Pokémon data

Run commands from the repository root after `vp install`. The website reads `.data/dataset/manifest.json`. The separate `.data/state/` directory holds the active run, cached GraphQL responses and request budget. Git ignores both directories. A website build never refreshes the data.

## Use an existing snapshot

Check `schemaVersion` in `.data/dataset/manifest.json` before deciding whether to download anything.

| What you have                                                | What to do                                                                                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4 with its files                                      | Run `vp run dev`.                                                                                                                                              |
| Schema 3 with full references and species                    | Run `vp run data:republish` to generate schema 4 offline.                                                                                                      |
| Schema 2 or older                                            | [Start a new refresh](#start-a-new-refresh). These versions lack egg groups, regional numbers and cries.                                                       |
| A complete, compatible `.data/state/` but no published files | Run `vp run data:publish` to validate and publish cached responses offline.                                                                                    |
| Access to the private R2 bucket                              | Set the [R2 credentials](deployment.md#credentials) and run `vp node apps/website/scripts/r2.ts data-pull --reuse-local`. Republish if the result is schema 3. |
| None of the above                                            | Run `vp run data:refresh`. No credentials or schema download needed.                                                                                           |

If the dataset is still in `apps/website/static/data/`, move the whole directory to `.data/dataset/` before starting Vite. Preserve `.data/state/` and any existing revisions. Don't put data under `static/`: the site exports that directory to the public web.

Restart the dev server after changing the snapshot. The build pins the dataset revision, so an open page never switches data underneath the reader.

## Refresh and resume

```sh
vp run data:refresh
vp run data:status
```

`data:refresh` starts a run if none exists. Otherwise it reuses compatible work, including a completed run. `data:status` reports the checkpoint, publication, remaining requests, `cooldownUntil` and `nextBudgetAt`.

- **Exit 0:** the command succeeded.
- **Exit 2:** the run is incomplete. Wait for any cooldown or budget reset, then repeat `vp run data:refresh`. Offline publication can also return 2 if a page is missing.
- **Exit 1:** fix the reported error. A failed validation or a change in source counts during extraction leaves the published manifest untouched.

The CLI makes at most 60 attempts per rolling hour, including failed requests. HTTP 429 and `Retry-After` can impose a longer cooldown. It doesn't wait or retry in a loop. Use one state directory for jobs sharing the endpoint. Jobs on the same public IP also share the upstream allowance. Never delete `rate.json` to reset the budget.

To limit a single invocation, call the CLI directly without an extra `--`. Pass `--state-dir` explicitly: the bare CLI otherwise uses a cache in your home directory.

```sh
vp node tools/data/src/cli.ts refresh --state-dir .data/state --out-dir .data/dataset --max-requests 3
```

## Start a new refresh

Use `--fresh` **once** for new source data or to replace an incompatible run. Resume with `vp run data:refresh`, without `--fresh`.

```sh
vp node tools/data/src/cli.ts refresh --state-dir .data/state --out-dir .data/dataset --fresh
```

[GitHub Actions](deployment.md#release-workflows) uses `refresh --auto`. It resumes an unfinished run only when the cache format, endpoint, schema and queries match. Otherwise it starts a new run. `--auto` defaults to the public PokéAPI GraphQL `v1beta2` endpoint; a plain refresh or `publish` uses the saved endpoint and rejects incompatible work. Neither restart mode clears the request ledger, cooldown or last good publication.

The pipeline fetches 25 species per page. For 1,025 species that takes 41 pages plus references, encounter lookups and two census checks: 45 requests. Counts can change. Each POST includes a `queryHash` derived from the request identity so an upstream proxy can distinguish different bodies. The mapper joins encounter lookups by ID. Independent counts catch truncated collections and missing relationships before publication.

## Publish offline

`vp run data:publish` starts from cached GraphQL responses. `vp run data:republish` starts from a published snapshot, verifies the full source files against their byte counts and SHA-256 digests, then rebuilds the browser files. It needs neither the ingestion cache nor the network. It preserves source provenance and produces the same revision for unchanged input and projections.

The publisher serializes each asset once, hashes and measures those bytes, then writes the immutable files before replacing the manifest atomically. Writer locks prevent concurrent updates to a state or output directory. Keep one output directory per deployment channel. Vite task caching is off for data commands because the pipeline manages its own cache and locks.

## Published files

Paths in the local manifest are relative to `.data/dataset/`. Each entry records a path, SHA-256 and byte count. Files live under `revisions/{datasetRevision}/`. The [public manifest](../apps/website/browser-assets.ts) omits both build inputs below.

| Private build input        | Contents                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `references.json`          | Complete game mappings, moves, abilities, items, text, machines, encounter coverage, source counts and labels |
| `pokemon/{speciesId}.json` | Complete species and variety records, including learnsets and encounter rows                                  |

| Browser file under `/data/revisions/{datasetRevision}/` | When it's used                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `games.json`                                            | Game selector and coverage                                                                   |
| `details/{speciesId}.json`                              | Pokémon overview and comparison, with encounter counts by variety and version                |
| `pokemon-references.json`                               | Historical mappings, machines, coverage, ability and item identities, and compact move stats |
| `evolution/{chainId}.json`                              | Related species, methods and source conditions                                               |
| `abilities/{abilityId}.json`                            | Ability descriptions and current effects, fetched when opening a preview                     |
| `encounters/{pokemonId}/{versionId}.json`               | Encounters for one variety and game, fetched near the viewport only for a positive count     |
| `search/{lang}.json`                                    | Pokémon names, aliases and species, variety and form IDs                                     |
| `search/references/{lang}.json`                         | Move, ability and item names, identifiers and move type IDs, including fallback languages    |

The **website build** also emits `/learners/{revision}/{moveId}.json`, `/breeding/{revision}/{speciesId}.json` and `/move-previews/{revision}/{lang}/{versionGroupId}.json`. They aren't in the dataset manifest. Rebuild the website to regenerate them. [Release retention](deployment.md#retention-and-recovery) keeps them available to older tabs.

## Change GraphQL queries

Edit the documents in [tools/data/graphql](../tools/data/graphql). To update the upstream schema and regenerate operation types:

```sh
vp run data:schema
vp run data:codegen
```

Introspection uses the same request budget. Keep `schema.json` local. Commit `schema-revision.json` and the generated types. Ordinary refreshes use those committed files. Formatting alone doesn't change the normalized schema or operation identity. Finish an active run before a substantive schema or query change, or start a fresh run and keep the ledger.

## Resolve a Pokémon

The [shared package](../packages/pokemon-data/src/index.ts) exports `resolvePokemon`, `validateSnapshot`, `buildSearchIndex` and `getMainSeriesGames`. It has no network, filesystem or UI dependency.

```ts
import { resolvePokemon } from "./packages/pokemon-data/src/index.ts";

const result = resolvePokemon(speciesRecord, references, {
  language: "fr",
  version: "platinum",
  form: "rotom-wash",
});
```

Use the species and reference objects from the same revision. Treat them as immutable: the resolver reuses indexes by object identity. Unsupported languages, unknown games and unrelated forms are errors. `status: available` means introduced, not proven obtainable. See [game and language rules](website.md#game-and-language-rules) for historical limits.
