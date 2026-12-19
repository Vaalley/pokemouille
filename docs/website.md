# Website guide

[Run locally](../README.md#run-locally) · [Game and language rules](#game-and-language-rules) · [Catalogues](#catalogues) · [Pokémon details](#pokémon-details) · [Exploration tools](#exploration-tools) · [Artwork and credits](#artwork-and-credits)

## Development and previews

Install [Vite+](https://viteplus.dev/guide/) and run `vp install` from the repository root. Vite+ downloads the Node version from [`.node-version`](../.node-version) and the pnpm version from [package.json](../package.json). Prepare a [local snapshot](data.md#use-an-existing-snapshot) before starting the website.

| Command                    | Purpose                                                                    |
| -------------------------- | -------------------------------------------------------------------------- |
| `vp run dev`               | Start SvelteKit in development mode.                                       |
| `vp check --deny-warnings` | Check formatting, lint and types.                                          |
| `vp test run`              | Run the tests once.                                                        |
| `vp run website#build`     | Sync SvelteKit, run `svelte-check` and prerender to `apps/website/build/`. |
| `vp run website#preview`   | Preview the production build with the local dataset.                       |
| `vp run -r build`          | Build all workspace packages as CI does.                                   |

Use the [local Workers preview](deployment.md#local-workers-preview) to test Cloudflare routing and headers. Both Vite servers expose only public projections under `/data/`. The [Vite config](../apps/website/vite.config.ts) keeps `.data/` and the large static export out of the file watcher. Watching thousands of generated directories can stall Windows startup. Restart the server after changing the data revision.

### Toolchain notes

- [Workspace settings](../pnpm-workspace.yaml) pin Vite+ and its aliased Vite core together. The hoisted install copies dependencies and disables automatic workspace-package hoisting to avoid Windows directory junctions. If a restricted process blocks the global `current` junction, use the installed versioned `vp.exe` and add its bin directory and the installed Node runtime directory to that process's `PATH`.
- Only `svelte-check` uses [tsconfig.svelte.json](../apps/website/tsconfig.svelte.json). It enables the TypeScript 7 mapper for `.svelte` files. Keep it out of the base config because `vp check` can't run external TypeScript plugins.
- Bits UI 2.24.3 and svelte-toolbelt 0.10.7 use version-specific overrides for runed 0.38.0, whose optional peer accepts SvelteKit 3. Revisit those overrides when upgrading either dependency.
- pnpm holds new releases for 24 hours. Review exact-version `minimumReleaseAgeExclude` entries and remove them once they age out. Don't exempt a whole package. [Dependabot](../.github/dependabot.yml) checks workspace dependencies and pinned GitHub Actions weekly.

## Game and language rules

The site covers main-series games, including remakes, Let's Go and Legends. DLC belongs to its base game. A side title or an empty expansion record doesn't establish support. There are no accounts, collections, favorites or team builder.

In production, `/` redirects to `/en/` with HTTP 308 and keeps the query string. The Vite preview uses the last language visited, or English if none is saved or JavaScript is off. Explicit `/en/`, `/fr/` and `/ja/` links always win. Language switching preserves the route and selected game. Missing French text falls back to English; Japanese tries standard Japanese, kana Japanese, then English. A missing name can fall back to its identifier. Never use another game's description to fill a translation gap.

For `/{lang}/pokemon/{speciesId}/?version=<game>&form=<form>`, the game comes from the URL, then the saved preference, then Scarlet. Generation shortcuts remember the last game viewed in each generation. Defaults are international Red for Generation I, Scarlet for IX and the first listed release otherwise. **All games** includes Japan-only versions. On phones, expand the generation and game control to see the shortcuts.

Use release chronology, not numeric ID order. A species or form can be introduced without being obtainable. Keep later introductions, unavailable mechanics, missing records and missing translations distinct. Never fill gaps in historical facts with modern values. Resolve each fact at the level the source supports:

| Scope               | Examples                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| Generation          | Historical types, base stats and ability slots, type matchups                                   |
| Exact version group | Learnsets, machines, regional dex mappings and move descriptions                                |
| Exact version       | Pokédex text and encounters                                                                     |
| Current source only | Catalogue stats, move battle properties, capture rate, hatch counter, egg groups and sex ratios |

PokéAPI GraphQL is the source for refreshes. The [data pipeline](data.md) handles requests and validation. Visitors never query the GraphQL API. Localized HTML contains species identity, including Legendary and Mythical labels. JavaScript resolves game and form panels so static pages don't show mechanics from the wrong game.

## Search and navigation

Press Ctrl+K or Cmd+K, or type outside a field. Global search accepts localized names, English and canonical aliases, and numeric IDs. It loads the dialog and language indexes once, keeps the draft while loading and [ranks locally](../apps/website/src/lib/search/rank.ts). A failed data download can retry in place. A failed module import offers a page reload.

Results show category, identity and, for Pokémon, introduction status. A form link keeps `form` even before the game list loads. Default forms omit it. Previous and Next keep an explicit game and drop the previous species' form. Resource links keep the game without unrelated filters or forms. Use the sidebar arrow, move to the left edge or swipe right from that edge to browse sections. The arrow works without JavaScript.

## Catalogues

Filters run locally across the full list and combine with AND. URLs support sharing, reset and browser Back/Forward. The Pokédex, Moves and Items show 48 entries per `page`. Filter and sort changes return to page one. Abilities stay on one page. Without JavaScript the unfiltered catalogues still link to every entry.

### Pokédex

`/{lang}/` lists current default-variety facts, not reconstructed stats for the selected game.

| Parameter              | Meaning                                                                           |
| ---------------------- | --------------------------------------------------------------------------------- |
| `q`                    | Localized name or National Dex number                                             |
| `type`, `ability`      | Current type and ordinary or hidden ability                                       |
| `generation`, `class`  | Introduction generation and `ordinary`, `legendary`, `mythical` or `baby`         |
| `minTotal`, `maxTotal` | Inclusive current base-stat total bounds                                          |
| `dex`                  | Regional Pokédex ID. Omit or use `1` for National.                                |
| `view`, `order`        | `list` or `table`; `asc` or `desc`                                                |
| `sort`                 | `number`, `name`, `hp`, `attack`, `defense`, `spatk`, `spdef`, `speed` or `total` |

Numbers and names default to ascending, stats to descending. Unknown stats sort last; National Dex number breaks ties. [Regional dexes](../apps/website/src/lib/data/regional-dex.ts) use exact version-group mappings, including DLC. Number sorting uses regional order. A malformed or wrong-game dex stays visibly invalid rather than silently switching to National. Membership doesn't establish availability.

### Moves, abilities and items

Use `/{lang}/move/`, `/{lang}/ability/` or `/{lang}/item/`. Append a numeric ID and trailing slash for a detail page. All support `q` for localized, English and canonical names. Moves also accept `type`, `category` (1 status, 2 physical, 3 special) and `sort=name|power|accuracy|pp`. Names sort ascending and numbers descending, with localized name and ID breaking ties. Missing or flexible values sort last. Zero power means no fixed power.

- Move and ability pages separate current effects from in-game descriptions grouped by source version group. Historical ability notes describe the effect **before** a recorded change. Missing history doesn't prove the effect stayed the same. The source lacks Japanese effect translations.
- Move details show current targets, flags, stat stages, ailments, hit and turn ranges, priority and chances. Signed drain uses damage dealt; negative drain means recoil. Signed healing uses maximum HP; `-25` means a 25% HP cost. Critical-hit modifiers are stages. The raw list keeps zeros separate from missing values because a zero chance can mean conditional or unspecified. See [source evidence](architecture.md#feature-projections-and-source-evidence).
- Item effects and descriptions don't establish game availability. Prices vary by game and currency. Evolution uses retain matching consumed or held items, conditions, alternatives, forms and ancestor context.
- TM/TR links require a machine mapping in the exact version group. Machine item pages list only machine-method learners in that group. Never infer a mapping from a number, description or disc icon. Move pages list all recorded learning methods. Ability pages resolve ordinary and hidden slots by generation, including explicit empty slots. Abilities start in Generation III and hidden abilities in V. Later forms are excluded; unknown introduction dates remain source gaps.

## Pokémon details

The overview shows the selected form's artwork, type, height, weight, base stats and abilities. Choose a form above the artwork. Dashed form borders indicate later introductions and dotted borders indicate unknown chronology. Game shortcuts use solid, dashed or unmarked borders with accessible descriptions. If both illustrations exist, select the artwork to switch between regular and shiny. Hover or focus a type, ability or move for its preview. Ability descriptions load on demand, while the link opens the full record.

### Figures and history

**More data** separates current facts, calculations and regional numbers. The [stat formulas](../apps/website/src/lib/data/stat-formulas.ts) give Level 50 and 100 bounds per stat, not a simultaneous legal build. Generations I and II use DVs 0 to 15 and stat experience 0 to 65,535. Generation I keeps a single Special stat. Later games use IVs 0 to 31, EVs 0 to 252 and hindering or beneficial Natures. Nature doesn't affect HP. Shedinja has one HP. Let's Go, Legends: Arceus and Legends: Z-A don't use an assumed ordinary formula.

Capture estimates assume one ordinary Poké Ball, full HP, no status and no modifiers. Generation II shows the HP-rounding range; Generation V onward is approximate. Special capture systems have no estimate. Hatch steps are approximate, unmodified cycle calculations where supported. Sword/Shield, Brilliant Diamond/Shining Pearl and Scarlet/Violet show cycles only. Games without breeding and absent counters remain distinct.

[History](../apps/website/src/lib/data/pokemon-history.ts) groups identical Pokédex text by exact source version in release order. Generation timelines preserve sparse bounds, unknown periods, missing slots and effort changes. They don't reconstruct every special game's mechanics.

### Evolution and moves

Evolution loads independently of the overview and has its own retry. Each branch follows the actual ancestry. **How it evolves** shows one alternative at a time: conditions within a method all apply, while separate methods are alternatives. A method's version group records introduction. A default row describes the latest main-generation expectation. Neither proves the method applies to the selected game.

[Form identities](../apps/website/src/lib/server/evolution-forms.ts) let the [tree](../apps/website/src/lib/data/evolution-tree.ts) distinguish regional branches such as Alolan Vulpix and Galarian Meowth. A required non-default parent can have its own card even without an incoming method. Cosmetic results stay on the species card. Later introductions remain visible with a badge. Item pages show methods inline.

Learnsets show one row per move with every recorded method, level and mastery requirement for the selected version group. Search by name or sort by name or battle values. On phones, expand a row to see its current battle values. A dash means no fixed value was recorded, not zero.

### Encounters and media

An encounter belongs to its `versionId` and variety. A reused slot's `versionGroupId` only describes its source. Group records by location, area and method. Preserve levels, conditions, defaults, rarity and source IDs. Slot percentages aren't overall rates and must not be added. A default condition isn't unconditional. Cosmetic forms share variety records. Keep unknown coverage, an empty game, an unmatched variety and no matching rows distinct. Missing encounters say nothing about gifts, trades, transfers or obtainability.

The gallery uses only recorded media for the selected variety. It shows pixel sprites, optional animations, HOME renders, game sprites, official illustrations, Dream World images and menu icons where available. Tabs remember their source. The gallery game picker doesn't change the page's game. Only the active collection mounts. Missing artwork and failed downloads have separate feedback.

The selected Current or Legacy cry loads ahead of playback. Play and seek on the waveform; the dots show amplitude, not a volume setting. Switching recording or Pokémon stops playback. A recording isn't tied to the selected game or a particular cosmetic form.

## Exploration tools

Paths below follow `/{lang}/`. Add `version=<game>` to share the game selection.

| Path and example query                  | What it answers                                                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare/?p=25&p=479~rotom-wash`        | Compare up to six distinct species or forms using the selected game's resolver.                                                                       |
| `moveset/?move=85&move=87`              | Find varieties with up to four distinct moves recorded in the same version group. This doesn't prove simultaneous legality or transfer compatibility. |
| `egg-group/` and `egg-group/{id}/`      | Browse groups and members. Pokémon pages load donor candidates on demand.                                                                             |
| `location/?q=...` and `location/{id}/`  | Browse regions and exact-version encounter slots, areas, methods and conditions.                                                                      |
| `types/?type=...&type2=...`             | Check defensive matchups and historical type membership. `type2` is optional.                                                                         |
| `types/coverage/?attack=...&attack=...` | Check the best offensive multiplier against single and dual types. Recorded combinations stay distinct from theoretical pairs.                        |

[Breeding candidates](../apps/website/src/lib/data/breeding.ts) require exact-group learning, known chronology and compatible sex and egg groups. Ditto, babies, Undiscovered and games without breeding have separate rules. Scarlet/Violet Mirror Herb transfer ignores sex, species and groups. Egg-only chains can remain unresolved in either case. Current groups and sex ratios lack historical bounds. Candidate lists don't prove inheritance for a cosmetic form or a legal combination.

[Type matchups](../apps/website/src/lib/data/type-matchups.ts) use PokéAPI's [current](https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/type_efficacy.csv) and [historical](https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/type_efficacy_past.csv) tables. They include Generation I differences and Steel's pre-Generation VI resistances. Dark and Steel start in II, Fairy in VI. Multipliers combine both defending types, including immunity, cancellation, ×4 and ×¼. The summary omits neutral results. Abilities, items, moves and special battle rules aren't included. Unavailable selections remain visible in shared URLs. Nonstandard types have no invented chart.

One selected type matches any variety containing it; two require the exact pair in either order. The list groups cosmetic forms by variety. Without a default it uses the earliest known form, or the variety identifier with an explicit gap if chronology is unknown. Links preserve that choice. Decorative icons represent base species.

## Layout and accessibility

[Shared styles](../apps/website/src/app.css) define typography, controls, filters, facts, notes, results and link states. Themes persist in the browser and apply before first paint. Dark is the default. The theme button shows a generation-specific sprite or text. Inter covers body text, Pixelify Sans the display labels, and system fonts cover missing glyphs, including Japanese.

Keep the 90rem content limit, square 2px control borders, visible keyboard focus and separate `--border-strong` and `--border` tokens. Test contrast on both surface colors. Forced colors restore native controls. Touch and forced-colors modes use native scrollbars. On narrow screens the overview stacks, long headings wrap and numbers stay together.

[Scrollable regions](../apps/website/src/lib/actions/scrollable.ts) enter the tab order only when content overflows. Keep table scrolling local, headings and key labels visible, and keyboard scrolling native. Comparison pins Pokémon headings and row labels. Removing a column moves focus to a neighboring control; clearing returns it to the picker. Stat bars use a fixed 0 to 255 scale and retain numeric text. Type charts use explicit multipliers and distinct borders, not color alone.

## Artwork and credits

- The local [Pokémon Showdown sheet](https://play.pokemonshowdown.com/sprites/pokemonicons-sheet.png?v22) supplies 40 × 30 base-species icons in 12 columns. `apps/website/src/lib/assets/pokemon-icons.png` has SHA-256 `81c713b8f4d94f7f577c546974e3d562d90b38c98b38b1b63b2a953b9acfca2a`. [Showdown credits](https://pokemonshowdown.com/credits) include leparagon, the Smogon sprite projects and Kalalokki. The 32 × 14 Physical, Special and Status symbols come from [Showdown's category sprites](https://play.pokemonshowdown.com/sprites/categories/), which list no separate asset license.
- Type emblems adapt [partywhale/pokemon-type-icons](https://github.com/partywhale/pokemon-type-icons) by James Watkins ([MIT license](../apps/website/static/type-icons/LICENSE)).
- [PokéAPI's item sprites](https://github.com/PokeAPI/sprites/tree/6e7928dcbd547d50b5c644fe76e093e8da98ac3f/sprites/items) are vendored in `tools/sprites/item-icons/`. Run `vp run sprites:item-icons` to rebuild `apps/website/src/lib/assets/item-icons.png` and [the slot map](../apps/website/src/lib/data/item-icons.ts). The 960 × 870 RGBA sheet packs 898 icons in 32 columns of 30 × 30 cells, sorted by identifier. SHA-256: `62450fcc176536d4fe56273f2fefe02dad3a36f539b0ae386065ff1b83de5a7e`. The packer centers 62 smaller 24 × 24 images and removes only transparent margins from 11 larger Legends: Arceus balls. Of the 2,223 item records, 863 match an identifier. The rest use a neutral placeholder. Type-colored TM discs illustrate moves, not machine availability. The Ability Capsule marks the ability category.
- The upstream CC0 notice remains with [the source icons](../tools/sprites/item-icons/LICENCE.txt) and [the published sheet](../apps/website/static/item-icons/LICENCE.txt). It reserves image rights to The Pokémon Company. Pokémon imagery belongs to Nintendo, Creatures Inc. and GAME FREAK. Detail artwork and recordings come from PokéAPI's media repositories. The build includes the Inter and Pixelify Sans licenses at `/font-licenses.txt`.

## Open items

Further layout work and native-speaker review of French and Japanese introduction labels remain open. Game-specific evolution methods and special mechanics need stronger source evidence. Offline installation hasn't started. A future service worker should cache the app shell and only the revision files a visitor opens, preserve revision pinning and offer an update when a new build or dataset is ready.
