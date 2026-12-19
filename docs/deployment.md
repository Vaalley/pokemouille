# Deployment and recovery

GitHub Actions deploys the static site to [pokemouille.app](https://pokemouille.app/). The site Worker reads browser data from a private R2 bucket. A second Worker redirects the original `workers.dev` address.

## Credentials

**Before the next push to `main`**, set the two `R2_` secrets in GitHub under **Settings → Secrets and variables → Actions**. Keep the existing Cloudflare account ID and deployment token. Don't disconnect the domain, recreate the bucket or reset the ingestion state.

| GitHub Actions secret   | Value                                                                   | Used by                     |
| ----------------------- | ----------------------------------------------------------------------- | --------------------------- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID                                                   | Storage and deployment      |
| `CLOUDFLARE_API_TOKEN`  | Worker deployment token for this account and the `pokemouille.app` zone | Deployment and verification |
| `R2_ACCESS_KEY_ID`      | Access Key ID from the R2 token                                         | R2 commands only            |
| `R2_SECRET_ACCESS_KEY`  | Secret Access Key from the same R2 token                                | R2 commands only            |

In Cloudflare, open **R2 → Manage API tokens**. Create an [Object Read & Write token](https://developers.cloudflare.com/r2/api/tokens/) restricted to `pokemouille-data`. Use the S3-compatible key pair, **not the API token value**. For the deployment token, check Workers Scripts edit and the zone permissions for the Custom Domain (Zone read and Workers Routes edit). The deployment step doesn't need R2 object credentials.

Remote R2 commands read the account ID and key pair from the process environment. They don't use `wrangler login` or the Worker token. Keep credentials out of tracked files, logs and example configs. `.env`, `.dev.vars` and their variants are ignored, except for `.example` templates.

## Local Workers preview

From the repository root with a [local snapshot](data.md#use-an-existing-snapshot):

```sh
vp run website#build
vp node apps/website/scripts/r2.ts sync --local
vp run cf:dev
```

This uses Wrangler's local bucket without credentials. Use it to test routing, response headers and R2 fallback. Vite preview alone doesn't reproduce Cloudflare's caching or security policies. **Omitting `--local` targets the real bucket.**

## New installation only

The static export exceeds the Workers Free file limit. Use Workers Paid, enable R2 and create `pokemouille-data` with `vp exec wrangler r2 bucket create pokemouille-data`. Leave public bucket access disabled, including `r2.dev` and custom domains. The [site configuration](../apps/website/wrangler.jsonc) binds this bucket as `DATA`.

For an **empty** bucket, seed it from a machine with a complete snapshot and its current `.data/state/`:

```sh
vp run website#build
vp node apps/website/scripts/r2.ts sync
vp node apps/website/scripts/r2.ts state-push
```

Then use **Deploy website** on `main`. Don't run the seed commands against an existing installation.

## Release workflows

- [Deploy website](../.github/workflows/deploy.yml) runs on pushes to `main` except changes limited to Markdown and `docs/`. It restores the source files and compares the publisher with the last completed release. Site-only changes skip dataset uploads. A publisher change triggers an offline rebuild. To force one, run the workflow manually with `projections` selected.
- [Refresh dataset](../.github/workflows/refresh.yml) runs Mondays at 03:17 UTC or manually on `main`. It restores the checkpoint, runs [refresh in automatic mode](data.md#start-a-new-refresh) and saves progress even if ingestion stops early. An incomplete run fails before deployment. After the budget or cooldown resets, run **Refresh dataset** again.

Both call [Validated release](../.github/workflows/release.yml). Only one release writes at a time. The workflows pass four named secrets, grant read-only repository access, pin external actions to commits and disable persisted checkout credentials. Only the steps that need storage or deployment credentials receive them.

The job installs the frozen lockfile, checks source freshness, runs lint, type checks and tests, then builds the site. Source data older than 14 days triggers a warning for site deployments and fails a refresh. The build must not contain a `data/` directory.

### Publication and domain cutover

1. `sync` uploads missing browser files, derived JSON and app chunks. It rejects conflicting bytes at an immutable path. Full references and species go into `state/releases/{revision}/{sha256}.jsonl.gz`. A private `ready.json` records the source digest, inventory, derived hashes and publisher fingerprint. The public `data/manifest.json` changes last. `sync --site-only` requires a verified active revision and leaves the dataset pointer alone.
2. `vp run cf:deploy` starts [the deploy script](../apps/website/scripts/deploy.ts). It deploys `pokemouille-site` to `pokemouille.app` first. Noninteractive Wrangler can reassign an existing Custom Domain, so check the domain owner and DNS record before the first release. Leave the old Worker attached until deployment.
3. The script reads the deployed version ID from Wrangler. It gives Cloudflare's API up to 60 seconds to confirm that `pokemouille.app` is enabled on `pokemouille-site` in production and that this exact version receives 100% of traffic. Only then does it replace `pokemouille` with the [legacy redirect](../apps/website/wrangler.redirect.jsonc), which returns HTTP 308 and preserves the path and query from `pokemouille.vaaleyou.workers.dev`. If verification fails, the legacy Worker stays unchanged.
4. After a data deployment, CI prunes old revisions and verifies retained files. Don't prune after a failed deployment.

`vp run cf:deploy` requires `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The check verifies the [Custom Domain](https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/list/) and [active deployment](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/list/), not browser availability. Bot protection can challenge public requests from CI. Check the [live site](https://pokemouille.app/) separately rather than weakening that protection.

## Retention and recovery

Run `vp node apps/website/scripts/r2.ts <command>` from the repository root. Add `--local` for the emulator. Avoid running remote writers alongside CI.

| Command                   | When to use it                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prepare`                 | Restore only private build inputs and choose the CI release plan. It can read a pre-archive publication without contacting PokéAPI.                          |
| `data-pull --reuse-local` | Restore a complete development snapshot. Reuse browser files only when their length and digest match.                                                        |
| `state-pull`              | Restore the saved ingestion run, cache and rate ledger. This is separate from the published dataset.                                                         |
| `state-push`              | Save validated local ingestion state to `state/state.tar.gz`. This replaces the remote checkpoint.                                                           |
| `prune`                   | Keep the deployed revision and the two previous distinct revisions, including their archives and derived JSON. App chunks and ingestion state are excluded.  |
| `verify-retention`        | Check retained inventories and repair missing learners, breeding and move previews from source. For releases with recorded hashes, rebuilt bytes must match. |

A source restore verifies the compressed archive and each source record. A state restore checks size and SHA-256 before extraction. Legacy single-part uploads without SHA-256 can use the provider's MD5. A mismatched SHA-256 never falls back to MD5.

`state-pull` validates the archive in a temporary directory, including filenames, file types, sizes, checkpoint, cached responses and ledger. It merges local request reservations and cooldowns before switching directories under a writer lock. The previous nonempty state stays in `.data/state.previous/`. A failed replacement attempts to restore the previous directory. If that also fails, the error gives the retained path. Keep that copy and the rate ledger; don't replace them with an empty state or upload an unverified backup.

## Delivery and browser policy

Cloudflare serves localized pages and other matching static assets directly. The [site Worker](../apps/website/worker/index.ts) runs first on `/` to redirect GET and HEAD requests to `/en/` with HTTP 308, preserving the query string. It also handles `/data/*`, `/_metrics` and `/_csp-report` first. Static misses can fall back to retained chunks and derived JSON. The Worker serves only allowed browser files from the bucket. Full source archives and ingestion state share the bucket but have no public route. Retained schema-3 tabs can still fetch their original species and search files.

HTML, `/_app/version.json` and `/data/manifest.json` revalidate with an ETag. Revision files, `/_app/immutable/`, `/learners/`, `/breeding/` and `/move-previews/` use a one-year immutable cache. Keep old files available while those revisions are retained.

[Static response headers](../apps/website/static/_headers) deny framing, disable MIME sniffing, set `strict-origin-when-cross-origin` and deny camera, microphone and geolocation access. The Content Security Policy is **report-only**. Check `csp_violation` logs while testing hydration, theme selection, search, artwork, cry playback and navigation before enforcing it. Inter and Pixelify Sans load from the site. Their licenses ship at `/font-licenses.txt`.

## Monitoring and privacy

GitHub Actions summaries show build duration, export size, file count and R2 operations, including retries. In Workers Logs, filter the `event` field:

| Event            | What to inspect                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `asset_delivery` | Compare cache hits, misses, status and `durationMs` by asset category. Duration ends at response headers. `bypass` covers mutable files and HEAD. Static hits don't reach the Worker. |
| `client_metric`  | Group by `name` and check p75 `value`: LCP and INP in milliseconds, CLS as a score. For `data`, group latency and failures by `resource` and `outcome`.                               |
| `csp_violation`  | Review directive and blocked resource category. The handler discards raw reports and URLs.                                                                                            |

The site disables automatic invocation logs and keeps explicit application logs. The redirect Worker disables observability. Web Vitals and download timings sample 10% of production page loads and all local production previews. Metrics omit cookies, referrers, URLs and visitor IDs. Both handlers discard reports when Do Not Track or Global Privacy Control is enabled. They accept same-origin reports only, up to 128 bytes for metrics and 8 KiB for CSP.
