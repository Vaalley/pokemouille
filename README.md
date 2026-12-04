# Pokémouille

A multilingual, game-aware Pokédex built with Vite+ and SvelteKit, live at <https://pokemouille.app/>. Localized browsing, Pokémon histories and calculated figures, regional dexes, breeding references, moveset search, locations, comparison, type coverage, opt-in cries, and instant global search are implemented in English, French, and Japanese.

**Architecture:** [text guide](docs/architecture.md) · [SVG](docs/architecture.svg) · [PNG](docs/architecture.png). Start here when changing data ingestion, prerendering, browser-side resolution, or Cloudflare delivery.

## Product rules

- **Scope:** all main-series games (remakes, Let's Go, Legends), selector grouped by generation, default **Scarlet**. Languages **en, fr, ja**, interface included. No accounts, favorites, team building or collection tracking.
- **Data source:** public PokéAPI GraphQL `v1beta2`, ingested in bounded, resumable weekly/manual refreshes. No Docker or database operations; CSV/REST sources only with explicit agreement.
- **Historical correctness:** never let modern types, stats, abilities, learnsets or effects leak into older games. Resolve each field by its real generation / version group / version semantics, never from numeric ID order. Unsupported facts are shown as unknown or omitted with an explanation, never guessed (no guessed inheritance, availability or modern-data substitutes).
- **Missing states stay distinct:** not introduced yet, unavailable in this game, missing source data, missing translation.
- **Text fallback:** requested language → English → identifier (Japanese: `ja` → `ja-hrkt` → English). Never substitute another game's text to get a translation.
- **URLs carry meaning:** language, game and form live in the URL; navigation and search results preserve them; explicit localized links are never redirected to the visitor's language.
- **Static delivery:** visitors never call PokéAPI. Game/form panels resolve in the browser (no default-game mechanics in prerendered HTML) and need JavaScript.

## Open items

- Further visual direction and layout refinement.
- Game-specific evolution applicability and special game-mechanics rules: need sufficient source evidence before display.
- Native-speaker review of the fr/ja "not introduced" wording.
- **Later — installable offline mode (PWA):** not started. Add a service worker that caches the app shell and the immutable `data/revisions/*` files the visitor has opened, a web app manifest, and an "update ready" banner when a new deployment or dataset revision is available. Keep revision pinning and the caching contract below intact.

## Setup and verification

Use the repository's pinned toolchain: Node 26.14.0 (`.node-version`; `vp` downloads it), Vite+ 1.9.0, and pnpm 12.26.0.

```sh
vp install
vp check
vp test
vp run -r build
```

The workspace uses copied/hoisted dependencies and disables automatic workspace-package hoisting to avoid untrusted Windows directory junction traversal. Vite+ and its aliased Vite core are pinned together at 1.9.0 / 8.4.0. TypeScript stays on the latest compatible 6.0 patch (`~6.0.3`): SvelteKit 3.4 and svelte-check 4.7 still require the TypeScript 6 compiler API and do not support TypeScript 7. Exact-version `minimumReleaseAgeExclude` entries permit the freshly updated packages without disabling the release-age policy globally.

Bits UI 2.22.0 and its svelte-toolbelt 0.10.7 dependency use narrowly scoped overrides to runed 0.38.0, whose optional SvelteKit peer supports Kit 3. Keep these overrides scoped to the checked dependency versions and revisit them when upgrading those packages.

On a restricted Windows process where the global `current` junction is blocked, invoke the installed versioned `vp.exe` directly and put its bin directory and the installed Node runtime directory on the process PATH. This does not require changing Windows security settings.

Scrollable tables and bounded reference lists use `src/lib/actions/scrollable.ts` to join the tab order only while their visible content overflows. Resize/content observers keep that state current; labels, descriptions, focus rings, and native arrow/PageDown scrolling remain intact without assigning interactive roles to reference content.

## Website

`apps/website` is a SvelteKit 3 static site (`adapter-static`, config in `apps/website/vite.config.ts`). It reads the published snapshot from `apps/website/static/data`, so publish a dataset first (`vp run data:publish` reuses cached responses without requests).

```sh
vp run dev               # development server
vp run website#build     # svelte-check + prerender to apps/website/build
vp run cf:dev            # production-like Workers preview with real cache headers (see Deployment)
```

Development ignores the adapter's generated `apps/website/build/` tree when installing file watchers. A full static export contains thousands of page directories; watching that old output caused multi-minute Windows startup stalls even after Vite reported “ready.” Keep this exclusion if the dev-server configuration changes, and update it if the adapter output directory is renamed. Source files and `static/data/` remain watched; no build deletion or dataset refresh is required.

Routes: `/` (language choice; redirects with JavaScript), `/{lang}/` (Pokédex list/table), `/{lang}/pokemon/{speciesId}/?version=<game>&form=<form>`, and the exploration routes below. All 3 × 1,025 species pages are prerendered with game-independent identity only; game/form panels resolve in the browser (game precedence: URL → saved preference → Scarlet). Global search opens with Ctrl/Cmd+K or by typing outside a field, without a navbar button. Ranking in `apps/website/src/lib/search/rank.ts` combines the per-language Pokémon index with compact resource names, so typing never fetches. Results accept localized names, English/canonical aliases and numeric IDs, carry localized category labels, and preserve game context. Only Pokémon results carry introduction status; resource records remain current, not proof of game availability. Interactive controls use headless Bits UI with shared functional styling.

Layout and theme colours are shared through `apps/website/src/app.css`: `.page-header` (kind/number, name, context), `.properties` (label/value facts), `.figures` (short labelled numbers), `.definitions` (long text), `.filters`/`.filter-field` (catalogue and type filters), `.note` (scope and caveats) and `.result-count`. Pokémon pages place their open identity/imagery hero before the stats/species overview, evolution and the remaining reference sections.

The site uses neutral dark and light palettes, with dark as the default. A single theme button in the strip shows the active theme’s Pokémon sprite from the selected game’s generation, or a text label when no pair is defined. The choice is saved in the browser and applied before first paint. Forced-colour mode restores system colours.

Pokémon detail pages open with a two-column overview card, stacked on narrow screens. The name, National Dex number, and section headings use Pixelify Sans. Height and weight sit under the type badge, followed by the More data dialog. The dialog separates current source values, selected-game calculations with expandable methodology, and any recorded regional Pokédex numbers. Regional numbers do not indicate whether the Pokémon can be obtained. The base-stat heading shows the selected generation; the table includes Level 50 and 100 ranges where supported and scrolls within its frame on narrow screens. Neighboring Pokémon links sit above the card.
Evolution is the first section below the overview card. Sprite cards link to the relevant Pokémon or form while keeping the selected game; the current Pokémon is highlighted, and evolution requirements expand on demand.
Pokémon with multiple forms use wrapping shortcuts above the artwork. The active form is highlighted; known transformations and forms with distinct artwork use icons or sprites, and forms without a distinct image use names. Dashed and dotted borders mark forms not yet introduced or with unknown introduction status, respectively.
When both official illustrations are recorded for the selected variety, the artwork itself switches between regular and shiny. Hovering over it shows a sparkle cursor.
Abilities sit directly beneath Base stats in the overview card. The compact links wrap on narrow screens, label hidden abilities, and preview selected-game descriptions on hover.
Hovering over the type badge shows a compact, generation-specific defensive preview grouped by weaknesses, resistances, and immunities. The badge still links to the full chart.

Typography uses Inter for body text, controls, headings and data, with system sans-serif fonts covering Japanese and remote-font failures.

The default Pokédex list uses compact, lightly bordered cards with one full-card Pokémon link. Each places its name before the quieter dex number, with current type badges and an existing sprite-sheet icon, without a separate shaded icon tile. Regional cards retain both regional and National numbers. Hover and keyboard focus share an accent border and underlined name, with an explicit focus ring. Resource item/ability catalogues use fine-rule browsing rows. Tables align numeric columns, expose inactive/active sort affordances, and contain horizontal scrolling. Non-interactive card type badges avoid nested links.

The Pokédex catalogue groups search and Pokédex selection in one restrained filter panel, with advanced criteria in a native disclosure and active count. A quiet results row groups the live count, removable active-filter chips, Clear filters, and responsive display/sort/order controls; their DOM and keyboard order remain stable on phones. Resource catalogues share this hierarchy, including counted move type/category filters. Source explanations, actual loading/empty/invalid/disabled states and no-JavaScript fallbacks remain available. Filters and results derive from URL state, including shared links and Back/Forward; resets preserve existing semantics and search focus.

Pokémon details retain species identity, official artwork, game and form controls, cry playback, all reference sections, and their loading and recovery states.
Sprite galleries retain their tabs, source controls, counts, and scope notes.

Egg Groups is available in both the desktop header navigation and mobile Browse menu, with English/French/Japanese labels. Its link preserves the selected game and marks both the directory and member pages as the current section.

Egg Group directory and member pages prerender without game query parameters; URL and saved-game context are resolved only in the browser.

Pokémon history combines base-stat and effort timelines in one compact wrapping table, with vertically separated generation ranges and unboxed type/ability groups. A thin chronological rule distinguishes multi-segment timelines; single segments stay unruled. Every recorded range, value, slot and missing-history caveat remains available. Pokédex entries use bounded prose and source-game labels with a selected-version marker, preserving every entry and per-version language fallback. Overview facts use aligned label/value rows and narrow-screen stacking; raw source fields and mechanics assumptions remain accessible. Encounter location groups and breeding candidates retain native disclosures and all source/provenance details, including ordinary parent sources, unresolved egg-only chains and Mirror Herb transfer. Nested decorative strips are removed, not source distinctions or content.

Move, ability and item details use `.detail-feedback` styles for loading, error and missing-data states. Pokémon details show the same kinds of feedback as plain text with retry actions where applicable.

On Pokémon details, evolution families are nested lists and two-row dot-matrix bars visualize base stats on a fixed 0–255 scale. Filled dots shift from red through orange, gold, and green to blue as the stat rises; the exact value remains visible beside the bar. Item pages retain the styled evolution tree.

Item, ability and move details use open `.resource-detail` title blocks rather than boxed headers. `.properties` align unboxed label/value rows on fine rules, `.figures` give labelled values an open strip, and `.definitions` keep long text bounded and readable. Short and full effects remain distinct, ability history remains grouped by game, and raw fields retain zero/variable/missing distinctions. Related Pokémon, machines, learners and item evolution families use quiet rows or existing native disclosures; every record, condition, source caveat and game/form link remains available. `.detail-table` regions retain local scrolling and sticky headings.

Location and Egg Group directories use plain regional/group headings, quiet counts and fine-rule navigation rows rather than repeated shaded leading strips. Filters retain visible scope/search guidance, reset and empty states. Location areas preserve native disclosures and all encounter slots, conditions, source IDs and rarity meanings; member/encounter tables scroll locally with sticky headings.

The site root opens the last language you visited, or English if none is saved. Without JavaScript, the root opens English and the header still links to the other languages.

Comparison, moveset search, matchups and coverage share open tool headings, bounded provenance and restrained selection groups. Comparison preserves up to six Pokémon columns with sticky labels/headings and local keyboard/touch scrolling. Moveset suggestions, selected moves, per-move counts and every result remain distinct. Coverage retains native checkbox selection, bold/checked active states, unavailable-type feedback and semantic solid/dashed/double multiplier patterns; below 30rem the 18 choices use two columns with 44px label targets. Dense charts keep local scrolling instead of widening the page.

Static type and damage-class icons use relative `asset()` arguments, keeping asset-base resolution compatible with SvelteKit without leading-slash warnings.

The shared header starts with full-width generation shortcuts, the All games dropdown, and a compact language picker. At 48rem and below, a non-sticky disclosure shows the current generation and game beside the always-visible language picker. Opening it reveals a generation grid and a full-width All games button in the page flow. Each shortcut restores the last game viewed in that generation or opens a default release (international Red for Gen 1, Scarlet for Gen 9, and the first listed release otherwise). All games identifies the active game and lists every supported release by generation, including Japan-only versions. Game-specific URLs still select an exact release. Below the strip, Pokémon, Moves, Abilities and Items are primary links and the remaining five sections are in a localized native More disclosure. At 72rem and below, the Browse menu exposes all nine links.

The game strip has a 2px bottom rule, and its controls use square 2px borders. On Pokémon detail pages, generation shortcuts mark whether the selected Pokémon or form was introduced by the target game: solid for already introduced, dashed for not yet introduced, and unmarked if unknown. All games highlights the selected option without icons. Both shortcuts and exact game options include screen-reader descriptions for known introduction status, which does not establish obtainability or field completeness.

Game strip buttons and the All games generation headings use Pixelify Sans, with system font fallback for unsupported characters. Game names in the dropdown retain the site’s body font.

Stat-table headings can wrap on narrow screens; numeric ranges stay unbroken. This keeps translated headings from widening the entire page.

Shared UI borders are 2px with square corners. Keyboard focus rings remain explicit, and shared content is capped at 90rem with responsive gutters.
On desktop, scrollbars use a solid square thumb with a centered six-dot grip where the browser supports it. Touch and forced-colors modes retain native scrollbars.
The game strip, navbar, and Pokémon overview share those gutters and the same content width. Language and theme sit at the strip’s right edge; header divider rules still span the viewport.
The navbar uses compact Pixelify Sans tabs with a square 2px frame for the current section only. On narrow screens it collapses to a Browse menu with the same current-section marker.

Control outlines use `--border-strong`, separate from subtle decorative `--border` surfaces. The light and four dark palettes give header buttons, fields and inactive tabs stronger boundaries; hover/focus and selected states still use the accent. Keep control borders distinguishable on both `--surface` and `--surface-muted` when adjusting a palette.

Legendary and Mythical Pokémon are identified by localized labels included in the static page, before client-side data loads.

Pokémon pages start species data, compact detail references, and games in parallel after mount; game/form resolution still waits for URL → saved preference → Scarlet context. Evolution starts as soon as the species record arrives, independently of references and games. The overview does not wait for the chain: evolution has its own localized loading/error state and retry button, and late results from a previous species are ignored. Global search lazily loads compact resource metadata rather than full reference prose; the type-matchup page receives its small type-name list in prerendered page data and downloads only games.

Keyboard search loads `SearchDialogContent.svelte`, result renderers, and search-only icon mappings on first opening, with draft input preserved while the module arrives. Closing and reopening reuse the loaded component and prepared index. Data failures retry in place. A failed JavaScript module download offers a localized page-reload action because the browser caches failed imports. Pages that otherwise need item icons still load their mapping normally.

Global search uses a square, stable-height dialog with a pixel-font header (up to 48rem wide and 44rem high, bounded by the viewport; nearly full-screen below 30rem). Compact result rows keep icons and names prominent, with category, ID, parent species, and introduction notes as secondary details. The active result gets a square 2px border, and a footer shows keyboard shortcuts on devices with a fine pointer and hover support. Results scroll independently of the query field.

Search results preserve the selected Pokémon form even while the game list is loading or unavailable. Without a resolved or explicit game, the result link carries `?form=` alone and lets the detail page resolve the game normally; default-form results omit `form`.

Pokémon detail Previous/Next links retain an explicit `?version=` while the game list is loading or unavailable, and clear the previous species' form. After game resolution they use the resolved game as usual.

The National Pokédex list uses compact, decorative 40 × 30px box-style icons for all 1,025 species. `PokemonIcon.svelte` reads National Dex slots from one locally served [Pokémon Showdown sprite sheet](https://play.pokemonshowdown.com/sprites/pokemonicons-sheet.png?v22), so the list adds one image request rather than one per Pokémon and works without JavaScript. The vendored `static/pokemon-icons.png` has SHA-256 `81c713b8f4d94f7f577c546974e3d562d90b38c98b38b1b63b2a953b9acfca2a`; its layout is 12 columns of 40 × 30px cells. These are illustrative base-species icons, not selected-game or form-specific sprites. Pokémon imagery belongs to Nintendo / Creatures Inc. / GAME FREAK; sprite contributors and minisprite resizing are credited by [Pokémon Showdown](https://pokemonshowdown.com/credits) (including leparagon, the Smogon sprite projects, and Kalalokki). No dataset refresh is required.

Homepage filters combine localized name/National Dex number (`q`), current default-variety `type` and `ability` (ordinary or hidden), introduction `generation`, species `class=ordinary|legendary|mythical|baby`, and inclusive current base-stat-total bounds `minTotal`/`maxTotal`. `view=list|table`, `sort=number|name|hp|attack|defense|spatk|spdef|speed|total`, and `order=asc|desc` select the presentation; number/name default ascending, stats descending, unknown stats last, and ties use National Dex number. These are current catalogue facts, not selected-game mechanics. Filtering is local, combines with AND, and supports shared links, reset and Back/Forward through SvelteKit's shallow URL state. Without JavaScript the unfiltered static list remains reachable. Pokémon links preserve the selected game and clear unrelated forms.

`dex=<pokedexId>` restricts that same list/table to source-recorded regional numbers; number sorting then uses regional order. Choices include every base/DLC dex explicitly mapped to the selected game's **exact version group**, without borrowing another group's dex. National is the default (`dex=1` is equivalent); malformed or wrong-game selections stay visibly invalid rather than silently becoming National. Dex membership is not game availability or obtainability. See [`regional-dex.ts`](apps/website/src/lib/data/regional-dex.ts).

Pokémon detail pages include a localized sprite gallery using the resolved variety's existing `media.sprites`: pixel sprites, opt-in Showdown animations, Pokémon HOME renders, sprites by game (including recorded historical animations and grayscale/transparent variants), official regular/shiny artwork, Dream World illustrations, and menu icons by generation or game. Category tabs show one source at a time; the game picker groups releases by generation, and artwork/icon pickers keep those collections compact. Each category remembers its source while switching tabs. The gallery's game selection is independent of the page's game context; source sprites do not establish game availability. Only the active source's images mount, images load lazily, unavailable sources/views are omitted, and failed downloads show an explicit error. Changing Pokémon or form replaces the gallery with the newly resolved media; it never synthesizes URLs or falls back to another variety. Labels support English, French, and Japanese using existing localized game references. Detail images remain hosted by PokéAPI's sprite repository; the homepage icon sheet is local.

The sprite gallery displays the active source in a responsive grid with captions and missing-image feedback.

Pokémon detail pages display the selected form’s official artwork, with a localized note when the image is missing or fails to load. The independent sprite gallery still offers other image sources.

Evolution chains render as full-width branching cards with species icons, National Dex numbers, current-node markers, and game-preserving links. Branches stay in a single-column tree so connectors follow the actual ancestry: each child owns its connector, and the rail stops at the final child's heading rather than trailing below its card. Each method keeps its localized conditions, trigger, source version group, and default-row provenance; requirements combine with AND and alternative source methods with OR. Later-introduced species remain visible with a badge. Source evolution applicability remains unresolved: a method's version group records introduction, and a default row describes the latest main-generation expectation—not a verified method for every selected game.

Evolution stage names and links stay visible. Each stage's localized “How it evolves” disclosure starts collapsed and can be expanded independently by mouse, touch, or keyboard; navigating to another Pokémon or form resets the disclosures.
Each recorded method shows its trigger and requirements together. When a stage has multiple recorded methods, a picker shows one alternative at a time without expanding the whole branch.

A method whose resulting form belongs to a non-default variety gets its own card beside the species card, linking to that form; cosmetic results stay on the species card. A regional base form that no method produces still gets a card beside its species card when a later stage requires it, so Alolan Vulpix → Alolan Ninetales and Galarian Meowth → Perrserker branch apart from Vulpix → Ninetales and Meowth → Persian. A stage whose methods all require one such variety hangs under its card (Galarian Mr. Mime → Mr. Rime), otherwise under the species card. Required/resulting form conditions show localized form names. `apps/website/src/lib/server/evolution-forms.ts` projects these form identities from the chain's species records at prerender time, so the dataset schema is unchanged; `apps/website/src/lib/data/evolution-tree.ts` builds the display tree.

Move details live at `/{lang}/move/{moveId}/` and ability details at `/{lang}/ability/{abilityId}/`. Both are statically prerendered for English, French, and Japanese, and linked from Pokémon learnsets and ability sections. Links preserve an explicit `?version=` selection; language switching keeps the detail route and game context.

On Pokémon details, ability names remain links to their detail pages. Hovering or focusing a name opens a compact preview of the selected version group's in-game description, including the existing language fallback or missing-text explanation. Descriptions and current effect prose are no longer displayed inline; full effects remain on ability detail pages.

Pokémon learnsets sit below Evolution and show the selected version group in a single table. Each move appears once with every recorded learning method, level, and mastery requirement. Search filters by move name, and the table sorts by name or battle values. Hover or focus a move name to preview its in-game description for the selected games. On narrow screens, expand a move row for its battle values. Type icons, damage category, power, accuracy, PP and priority are current source values, not reconstructed historical stats. A dash means no fixed value is recorded, not zero.

Move pages show type, damage category, generation, power, accuracy, PP, priority, effect chance, effects, and in-game descriptions by version group. Ability pages show introduction generation, current effects, recorded mechanics history, and descriptions by version group. Historical ability notes describe the effect **before** the change in the named games; they are ordered by release chronology and are not a complete game-by-game mechanics reconstruction. Missing history does not imply that an ability never changed. Current move stats and effects are **not historical game-specific mechanics**, and a description does not prove availability in that game. Null move values remain explicitly “not applicable or variable”; missing descriptions/effects are shown as unavailable. Localization uses the same marked fallback as Pokémon pages (Japanese → kana Japanese → English; French → English). The source does not provide Japanese effect translations.

Move pages also show structured **current** battle properties: target, source flags, signed stat-stage changes, effect category and ailment, hit/turn ranges, healing/HP cost, drain/recoil, critical-hit stage modifier, and recorded effect chances. Positive drain is a percentage of damage dealt restored; negative drain is recoil. The separate signed healing field uses the user's maximum HP: positive values restore HP, while negative values display their positive magnitude as an HP cost (for example, Struggle's `-25` means a 25% maximum-HP cost, not damage-relative recoil). Critical-hit modifiers are stages, not probabilities. Source chance `0` can mean conditional or unspecified, not necessarily impossible or guaranteed. A compact summary omits most zero values; an expandable raw list preserves zero separately from missing metadata. Missing flags do not prove an interaction impossible, and effect prose remains necessary for conditions and exceptions.

Item details live at `/{lang}/item/{itemId}/`, prerendered for all 2,223 items in English, French, and Japanese. Pages show current short/full effects and descriptions grouped by their exact source version group; absent translations use marked fallbacks, and missing source text remains explicitly unavailable. These records do not establish historical mechanics or game availability. Item prices are not presented as a single global cost: upstream prices vary by game and currency.

Item pages include reverse evolution uses for both consumed evolution items and held-item requirements. Each matching source method retains **all** its conjunctive requirements, alternative methods, form identities, source version group and default-row provenance; ancestor stages provide context while unrelated branches/methods are omitted. These are source-recorded uses, not proof that the method applies in the selected game: game applicability remains explicitly unresolved.

Item and move pages link source TM/TR item-to-move mappings only for the selected game's **exact version group**. No mapping is carried forward, inferred from item numbering/names or effect prose, or implied by a move's decorative disc icon. Machine item pages list only varieties with the taught move's **machine** learn method in that same group, never level-up/egg/tutor learners. Known species/form introduction chronology excludes later introductions; unknown form chronology is excluded with a source-gap explanation, not called unavailable. Missing mappings or learners do not establish unobtainability.

`ItemLink.svelte` combines the localized name, a decorative 30 × 30px icon, and a game-preserving item link without unrelated form parameters. Evolution item/held-item requirements use it; global search also includes items with icons. Structured item references are linked by source ID, not guessed from arbitrary localized effect prose. `ItemIcon.svelte` reads every item icon from one locally served sprite sheet, so item lists add one image request rather than one per item. The 898 source icons are vendored in `tools/sprites/item-icons/` from [PokeAPI/sprites commit `6e7928dcbd547d50b5c644fe76e093e8da98ac3f`](https://github.com/PokeAPI/sprites/tree/6e7928dcbd547d50b5c644fe76e093e8da98ac3f/sprites/items); `vp run sprites:item-icons` packs them losslessly into `static/item-icons/sheet.png` (SHA-256 `62450fcc176536d4fe56273f2fefe02dad3a36f539b0ae386065ff1b83de5a7e`, 960 × 870px RGBA: 30 × 30px cells, 32 columns, sorted identifiers) and regenerates the identifier → slot map in `src/lib/data/item-icons.ts`. Most sources are 30 × 30px; 62 older 24 × 24px icons are centred unscaled, and 11 Legends: Arceus 32 × 32px balls lose only their fully transparent 1px margin. There are 863 exact identifier matches in the current item dataset; 1,360 items without matching sprites use a neutral placeholder, never another item's image or a missing-asset request. The upstream CC0 notice is retained in `static/item-icons/LICENCE.txt` and `tools/sprites/item-icons/LICENCE.txt`; image contents remain copyright The Pokémon Company, as the notice states.

Moves show a TM disc colored by the move's current source type (`MoveIcon.svelte`, reusing the vendored `tm-<type>.png` sprites) on move pages, learnsets, evolution move conditions, and search. The disc only illustrates type; it does not imply the move is available as a TM. Abilities have no per-ability icons in the games, so `AbilityIcon.svelte` uses the Ability Capsule sprite as a category marker on ability pages, Pokémon ability lists, and search. Search results also show Pokémon box icons and item icons, and the result list scrolls inside a viewport-bounded dialog.

Move catalogue category labels include locally served 32 × 14px Physical, Special, and Status symbols (`DamageClassIcon.svelte`). These unchanged game-style assets come from [Pokémon Showdown's category sprites](https://play.pokemonshowdown.com/sprites/categories/); localized text remains alongside the decorative icons, and native filter options remain text. The upstream asset directory does not supply an explicit asset license; Pokémon artwork rights remain with their respective owners.

Move pages list Pokémon varieties with learnsets in the selected game's **exact version group**, including recorded methods and levels. Ability pages list generation-resolved ordinary and hidden assignments, preserving per-slot historical upper bounds and explicit nulls; hidden abilities are excluded before Generation V, and all abilities before Generation III. These lists preserve selected game/form links and exclude forms introduced later according to release order rather than numeric group IDs. Unknown form-introduction chronology is reported as a source gap, not unavailability. Assignments do not prove obtainability or special-game battle mechanics.

`apps/website/src/lib/server/catalogue.ts` derives catalogue and reverse-relationship indexes from the published snapshot. It shares the revision-aware promise cache and bounded species reader in `server/snapshot.ts` with breeding and location projections: at most four full species records are read concurrently and discarded after projection. Browsers receive compact metadata or requested relationships, never a 1,025-detail-file fan-out.

Resource catalogues live at `/{lang}/move/`, `/{lang}/ability/`, and `/{lang}/item/`, with persistent header navigation. All support local localized/English/canonical-name search through `?q=`; moves also support current `?type=<typeId>&category=<damageClassId>` filters (1 status, 2 physical, 3 special). The move table shows current type/category, power, accuracy and PP and supports `?sort=name|power|accuracy|pp`: localized name ascending by default, numeric values descending, ties by localized name then ID. Missing/flexible values sort last (including zero power, which denotes no fixed power). Filters and sort combine, support reset and Back/Forward, and survive language/game changes. Detail links keep the selected game but omit catalogue filters and unrelated forms. Catalogues contain current source records, not verified selected-game availability; without JavaScript every entry remains reachable through unfiltered static pages. Only compact metadata is projected from the snapshot.

The resource catalogues use prominent search, a live count, removable filter chips and reset controls. Abilities and Items retain compact name-first lists with hover/focus feedback and wrapping names; Moves retains its dense reference table with aligned numeric columns and pinned names during horizontal scrolling. Decorative move discs hide on phones. Native disclosures retain source, translation, icon and current-value caveats. Removing chips preserves other criteria and game context; reset restores focus to search, with Moves retaining its full filter-and-sort reset.

The National Pokédex and resource catalogues show the complete list without pagination. Local filtering uses the full compact catalogue, and unfiltered lists are also available without JavaScript. Filter URLs and browser Back/Forward navigation preserve browsing state.

The exploration tools share the same semantic tokens and compact panels. Defensive matchups and offensive coverage show explicit multipliers with solid/bold weakness, dashed resistance and double-border immunity treatments; coverage charts contain scrolling and pin labels. Moveset search separates selection, counts and method/level results while keeping learnability versus legality caveats visible. Location directories emphasize regions and search feedback; encounter pages use initially open area disclosures and bounded tables, preserving every source row, condition and provenance note. Shared navigation and skip links have larger targets, header labels wrap, search controls remain reachable in short viewports, touch devices omit keyboard-only hints, and comparison guidance avoids redundant live announcements.

Types use `TypeBadge.svelte` with local [partywhale/pokemon-type-icons](https://github.com/partywhale/pokemon-type-icons) SVGs (MIT © James Watkins; license retained in `static/type-icons/LICENSE`). Pokémon detail links open the full resolved combination with `?type=<typeId>&type2=<typeId>` (or just `type` for a single type). Elsewhere, individual badges open `/{lang}/types/?type=<typeId>`. Links preserve the selected game through `version`. The types page has URL-backed selectors and shows combined **defensive** weaknesses, resistances, and immunities with incoming-damage multipliers. Both defending types are multiplied, including ×4, ×¼, immunity overrides, and neutral cancellation; neutral results are omitted. The chart follows the selected game's generation, and types not introduced then produce an explicit unavailable state. Invalid/nonstandard type selections do not receive an invented chart. Abilities, items, moves, battle effects, and special game rules are excluded explicitly. Query-dependent charts require JavaScript.

On Pokémon details, types share one link to the combined matchup chart for the selected game. Hovering or keyboard-focusing the badge opens one defensive-matchup preview.

The compact chart in `apps/website/src/lib/data/type-matchups.ts` is based on PokéAPI's [current](https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/type_efficacy.csv) and [historical](https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/type_efficacy_past.csv) efficacy tables, including Generation I differences and Steel's pre-Generation VI resistances. Dark/Steel start in Generation II and Fairy in Generation VI. Nonstandard types have no invented matchup chart. No dataset refresh or runtime API request is needed.

Type selectors disable choices that did not exist in the selected game's generation, using the same introduction rule as the matchup engine. A deep link selecting an unavailable type keeps that selection visible with the explicit unavailable state, so it can be corrected without silently changing the URL.

The types page also lists matching Pokémon and alternate varieties, with cosmetic forms of identical typing grouped into one entry per variety. One selected type includes both mono- and dual-type Pokémon containing it; two types require the exact pair in either order. Compact variety identities and historical type rows are projected during the existing bounded server snapshot pass; the browser filters this metadata locally, without fetching individual Pokémon records. Membership shares historical type selection with the detail resolver and respects species/form introduction chronology. Unknown chronology or missing type facts are reported explicitly. Introduction does not establish obtainability or special-game mechanics. Links preserve game and form; decorative icons illustrate the base species rather than the form.

If a grouped variety has multiple cosmetic forms but no default, its type-list entry selects the earliest form with a known introduction, using that form's identifier, localized name, and introduction order. The detail link therefore resolves the same form and chronology. Missing or unmapped dates do not erase known chronology; when none are known, the variety-identifier fallback and explicit chronology gap remain. This establishes that the selected form existed, not that every cosmetic form was available then.

Pokémon encounter locations use the selected **exact version** and resolved **variety**, never another version in the same group or a related variety. Records group by location, area and encounter method and retain level ranges, source slot/row IDs, slot rarity, recorded conditions and each condition value's source default flag. Slot percentages are not overall encounter rates and are not summed; “default” is source metadata, not an unconditional encounter. Cosmetic forms share variety-level records, so these do not confirm the selected cosmetic form's location. Missing states distinguish unknown form chronology, unmatched variety, unknown game coverage, a globally empty game, and a variety with no rows in a covered game. These records do not infer gifts, trades, transfers, other obtaining methods or game availability; absence never means unobtainable.

The encounter row's `versionId` determines its game. A slot's `versionGroupId` is retained source provenance, not an applicability rule: the source can reuse an older group's slot for a later exact-version encounter (including Yellow static encounters). Do not discard such rows or substitute the slot's group for the encounter's version.

### Historical detail and exploration tools

All features below have English, French, and Japanese UI and preserve the selected game through `version`; missing translations retain marked language fallback rather than borrowing another game's facts.

- **Calculated figures:** Pokémon stats include Level 50/100 per-stat ranges from the resolved historical base stats. Generations I–II use DV 0–15 and stat experience 0–65,535 (Generation I keeps single Special); III onward use IV 0/no EV/hindering Nature through IV 31/252 EV/beneficial Nature, with HP ignoring Nature and Shedinja's HP fixed at one. Maxima are individual bounds, not a simultaneously legal EV spread. Let's Go, Legends: Arceus, and Legends: Z-A do not receive an invented ordinary formula. Capture figures assume one ordinary Poké Ball, full HP, no status or other modifiers; Generation II shows the HP-rounding range, V+ is approximate, and special capture systems are not computed. Capture rate and hatch counter remain **current source scalars**, not historical game-specific values. Hatch steps are approximate unmodified cycle calculations where supported; Sword/Shield, BDSP and Scarlet/Violet retain cycles only, unsupported breeding games say so, and missing counters stay missing. Formula sources and rounding rules live in [`stat-formulas.ts`](apps/website/src/lib/data/stat-formulas.ts).
- **All Pokédex entries and history:** detail pages group identical text across exact source versions in release chronology, with per-version language fallback. Generation timelines resolve historical types, stats and ability slots through the same resolver; sparse bounds, unknown periods and empty slots remain explicit. Absence of history does not prove no changes, and generation rows do not establish every special game's mechanics. See [`pokemon-history.ts`](apps/website/src/lib/data/pokemon-history.ts).
- **Breeding:** `/{lang}/egg-group/` and `/{lang}/egg-group/{id}/` list source groups and members; Pokémon details show groups, sex ratios and lazily loaded egg-move donor candidates. Candidates require the recipient's egg move and donor learnset in the **exact version group**, compatible parent sex/group rules, and known introduction chronology. Non-egg learning is distinguished from egg-only/chain candidates whose acquisition chain is unresolved. Scarlet/Violet **Mirror Herb transfer** is separate from parent breeding and ignores sex/species/egg groups; an egg-only donor still has an unresolved acquisition chain. Current egg groups and sex ratios have no historical bounds, variety-level learnsets do not prove cosmetic-form inheritance, and candidates prove neither form/combination legality nor obtainability. Ditto, babies, Undiscovered and games without breeding are handled explicitly. See [`breeding.ts`](apps/website/src/lib/data/breeding.ts).
- **Moveset search:** `/{lang}/moveset/?move=<moveId>&move=<moveId>` accepts at most four distinct moves and intersects variety learners in the selected exact version group, retaining methods/levels and excluding later introductions. Unknown chronology is a gap, not unavailability. It checks individual recorded learning, **not simultaneous moveset legality**, transfer compatibility or acquisition chains.
- **Locations:** `/{lang}/location/` lists source encounter locations grouped by region, with local `q` name filtering; `/{lang}/location/{id}/?version=<game>` shows that location's exact-version encounters and source area/method/condition/slot details. The encounter caveats above apply equally to reverse location pages; a location with no rows is not proof of no gifts, trades or transfers.
- **Comparison:** `/{lang}/compare/?p=<speciesId>&p=<speciesId>~<formIdentifier>` accepts up to six distinct entries. Each uses the shared selected-game resolver for types, base stats and abilities, preserving historical unknowns and Generation I Special rather than inserting current values. URL state is shareable and survives navigation; this is a reference comparison, not team building.
  The picker uses a bordered setup panel, a live selection count, and distinct first/next Pokémon prompts. Selection headers are compact artwork/name/form cards with short remove buttons and full localized accessible labels; removing a column keeps focus on an adjacent remove control, while clearing returns focus to the picker. The bounded comparison region scrolls both ways, pinning Pokémon headers above and attribute labels on the left. Phone columns fit beside the pinned labels using the region's width. Its positioned container also keeps absolute screen-reader labels from widening the document. Stat values align with fluid 0–255 bars; the highest values use a restrained accent tint, retaining the existing tie and single/uniform-value rules. All historical values, unknowns, matchup notes and game/form links remain unchanged.
- **Offensive coverage:** `/{lang}/types/coverage/?attack=<typeId>&attack=<typeId>` uses repeated `attack` values for the selected attacking types. It shows best type-effectiveness coverage and resistant combinations, plus a chart against single/dual defending types, using the selected generation's chart and type introduction rules. Existing source combinations are distinguished from theoretical pairs. This models type multipliers only, not abilities, moves, battle modifiers or game obtainability.
  Neutral chart cells use secondary text; resisted and immune cells use full-strength text, while weaknesses remain bold. Multipliers stay explicit rather than relying on colour alone.
- **Cries:** Pokémon details group the **Current / Legacy** source toggle and icon-only playback button inside one outlined control, with a fixed-height dot-matrix waveform alongside. The player shares the artwork’s width. The selected recording loads in advance; the waveform displays progress and supports seeking. Dot columns show RMS amplitude over short windows, with no change to playback volume. Source or identity changes stop playback. These recordings are not attributed to the selected game or a particular cosmetic form.

See the [architecture source map and projection contracts](docs/architecture.md#feature-projections-and-source-evidence) for implementation boundaries.

**Schema-3 migration:** the manifest and offline `republish` now require schema version **3**. A schema-2 (or older) publication cannot be upgraded with offline `republish`: start a new refresh with the updated GraphQL operations and `--fresh` **once**, retain `.data/state` and its rate ledger/cooldown, then resume without `--fresh` until validation and publication complete. Schema 3 adds species `eggGroupIds` and `pokedexNumbers`, per-variety `cries`, encounter `location.regionId`, and reference `eggGroups`, `pokedexes` and `regions` (also in the Pokémon references projection); older cached responses cannot supply these facts. Do this before building/deploying the updated website. Offline republishing can only regenerate derived projections from an already compatible snapshot. Earlier requirements still apply: structured move mechanics, machine mappings, exact-version encounter coverage and per-variety encounters (schema 2), item `effects`/`flavorTexts`, ability `generationId`/`effectChanges` (including recorded empty arrays).

A fresh schema-3 ingestion has completed locally. Before external deployment, publish a compatible dataset to the deployment channel: ordinary CI download plus offline `republish` cannot upgrade an existing remote schema-2 publication.

## Generate the real dataset

Run from the repository root:

```sh
vp run data:refresh
vp run data:status
```

These tasks deliberately disable Vite Task caching: the pipeline owns its durable response cache and rate ledger. They use `.data/state` for state and `apps/website/static/data` for static output. Both are ignored generated files. Normal website builds never call PokéAPI.

Each upstream POST also carries a deterministic `queryHash` URL parameter derived from the complete local request identity (endpoint, schema/query/output versions, operation document/name and variables). This prevents the upstream proxy from returning a stale response for a different large POST body; the existing local cache, request budget and cooldown still apply. This transport-only correction does not require `--fresh` when the active run already matches the current documents.

The first refresh collects the complete dataset, validates all bounded collections/census relationships, and publishes only after successful validation. Current extraction uses 25-species pages, including per-variety learnsets and encounters: at 1,025 species, a complete run needs **45 GraphQL requests** (41 species pages, references, common encounter lookups, and before/after census). Common encounter locations, areas, slots, methods and condition labels are fetched once in a separate bounded query; species rows use scalar foreign keys and mapping joins them into the published records. Independent source counts validate bounded collections and lookup names against truncation. Changing upstream counts can increase request requirements.

### Resume, limits, and new refreshes

Use the CLI directly for options; do not pass an extra literal `--` to its argument parser:

```sh
node tools/data/src/cli.ts refresh --state-dir .data/state --out-dir apps/website/static/data --max-requests 3
```

Exit **0** means success, **2** means resumable/incomplete, and **1** means failure. After an incomplete run, repeat the same command without `--fresh`. Completed successful pages are reused. `status` reports cooldown and the next budget time. There is no automatic retry loop or waiting process.

The durable cap is **60 attempts per rolling hour**, including failed requests. HTTP 429/Retry-After persists a cooldown. All callers on the same public IP share PokéAPI's allowance; different state directories do not create independent upstream quotas. Use one shared state directory for all jobs targeting that endpoint. Do not delete the rate ledger to evade throttling.

Start a weekly or manually requested update with:

```sh
node tools/data/src/cli.ts refresh --state-dir .data/state --out-dir apps/website/static/data --fresh
```

Use `--fresh` **once** to start the new refresh; subsequent resumptions omit it. It deliberately discards reuse of previous-run responses, not the last-good published snapshot or rate ledger. Do not start a new refresh every website deployment. In CI, `.github/workflows/deploy.yml` restores and saves `.data/state` (successful responses, active-run metadata, rate/cooldown timestamps) as one archive in R2; see [Deployment](#deployment-cloudflare).

To validate and republish cached complete input without network access:

```sh
vp run data:publish
```

Missing cached pages exit incomplete; invalid or truncated data never replaces a working manifest. A writer lock with stale-lock recovery prevents concurrent updates to the same state/output directories. Use the same output directory for one deployment channel.

To regenerate derived assets from an existing published dataset without ingestion state or upstream requests:

```sh
node tools/data/src/cli.ts republish --out-dir apps/website/static/data
```

For an already schema-compatible snapshot, run this once before using a dataset published before the compact browser projections existed. It verifies the full reference/species assets against manifest hashes and sizes, validates the snapshot, preserves source provenance and previous revisions, and atomically publishes the new manifest. Repeating it on unchanged input produces the same revision. Normal deployment runs this step automatically after downloading the published dataset. It rejects older manifest schemas rather than fabricating newly required upstream fields.

## Published files

`manifest.json` points to immutable content-versioned assets under `revisions/{datasetRevision}/`:

- `references.json`: game mappings, localized labels, complete move records (including structured current battle properties), ability/item effects and descriptions, exact-group `machines`, exact-version `encounterCoverage`, source counts, and coverage.
- `pokemon-references.json`: detail-page references, retaining full abilities, historical mappings, `machines` and `encounterCoverage`; moves retain names/identities, type, damage category, power, accuracy, PP and priority, while items retain names/identities.
- `search/references.json`: move, ability, and item names/aliases/identities plus move type IDs, without effects or descriptions.
- `games.json`: the precomputed main-series game list (selector options and coverage), so `getGames()` no longer downloads `references.json`.
- `pokemon/{speciesId}.json`: one complete locale-independent species/variety bundle, including each variety's exact-version encounter rows, slot rarity, conditions and source default flags.
- `search/{en,fr,ja}.json`: compact names, aliases, and stable species/variety/form identities.
- `evolution/{chainId}.json`: chain membership and incoming source methods, with unresolved game applicability explicitly preserved.

Schema 3 also carries species egg groups/regional dex numbers, variety cries, encounter location region IDs, and egg-group/dex/region reference labels and mappings in the appropriate full/compact records.

The site build additionally prerenders immutable **derived** JSON at `/learners/{datasetRevision}/{moveId}.json` and `/breeding/{datasetRevision}/{speciesId}.json`. Moveset search downloads only selected moves' learner projections; breeding details fetch only their species projection when opened. These are build outputs, **not published dataset manifest files** and not assets regenerated by dataset `republish`. They must be uploaded/retained with the deployment.

Every manifest entry includes a relative path, SHA-256, and byte count. Publish assets first and atomically switch the manifest only after validation. Keep previous revisions available for active visitors; a failed refresh leaves the last-good manifest unchanged. Do not garbage-collect older revisions without an explicit retention policy.

Each emitted asset is canonically serialized once; that same text is hashed, measured, and atomically written, keeping immutable identities unchanged without duplicate serialization.

Caching contract: revalidate the root manifest, all prerendered HTML, and `_app/version.json` (`no-cache`/`must-revalidate` plus an `ETag`). Serve `data/revisions/*`, `_app/immutable/*`, `/learners/<revision>/*.json` and `/breeding/<revision>/*.json` with `Cache-Control: public, max-age=31536000, immutable`. Retain older dataset revisions, app chunks and derived JSON so open tabs keep working after redeployment. `vp preview` cannot demonstrate the Workers caching contract; use `vp run cf:dev`.

The browser does not read the manifest. `apps/website/vite.config.ts` builds the local manifest's `datasetRevision` into the app (`import.meta.env.DATASET_REVISION`), and the loader derives revision paths with `datasetFiles`/`revisionPath` from `packages/pokemon-data/src/paths.ts`, the same names publication writes. Prerendered pages and runtime downloads therefore always use the snapshot they were built from, and a tab keeps that revision until it loads new HTML. Restart `vp dev` after publishing a new revision. Prerendered `/{lang}/` pages preload `games.json`; Pokémon pages also preload their species file, `pokemon-references.json` and evolution chain (`hooks.server.ts`). The Pokémon route's browser `load` starts the same downloads, so hovering a Pokémon link (`data-sveltekit-preload-data="hover"`) warms them before navigation.

## Deployment (Cloudflare)

The site runs as a Cloudflare Worker with static assets (Workers Paid plan: the build has ~27k files, over the free plan's 20,000). Config: `apps/website/wrangler.jsonc`.

`https://pokemouille.app` is the canonical origin. The build emits a sitemap from prerendered localized pages and advertises it in `robots.txt`. The Worker issues a path- and query-preserving 308 from the legacy `workers.dev` hostname. Workers Static Assets cannot select Worker-first routing by hostname, so this also invokes the Worker for custom-domain static requests before handing them to the assets binding.

- **Pages and app code** are uploaded from `apps/website/build`. `static/_headers` marks `_app/immutable/*` immutable; everything else keeps the Workers default `public, max-age=0, must-revalidate` with an ETag.
- **The dataset and derived JSON are not uploaded with the Worker** (`static/.assetsignore` excludes them). They live in R2 bucket `pokemouille-data` under `data/manifest.json`, `data/revisions/...`, `learners/<revision>/...` and `breeding/<revision>/...`. `apps/website/worker/index.ts` serves those keys and retained `_app/immutable/*` chunks when no static asset matches. The manifest is `no-cache` with ETag/304; immutable objects use the edge Cache API (a no-op on `*.workers.dev`, active on a custom domain).
- **Retention:** After a successful production deploy, CI keeps the live dataset revision and the previous two distinct revisions. It verifies retained keys against each available publication manifest, archives the live manifest with its revision, and rebuilds missing learner and breeding JSON from that revision's source data where possible. Snapshots without a historical manifest or egg-group data are reported as not fully rollback-ready. Tabs and Worker rollbacks that reference a pruned dataset can no longer fetch it. Retained `_app/immutable/*` chunks and the ingestion-state archive are not pruned.

`apps/website/scripts/r2.ts` moves files:

| Command                     | Effect                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sync`                      | Uploads missing revision files, `_app/immutable/*`, learner and breeding JSON (never overwrites differing content), then `data/manifest.json` last. |
| `prune`                     | After deploying the local build, deletes dataset and derived files outside the three retained revisions.                                            |
| `verify-retention`          | After pruning, verifies retained files and backfills missing learner and breeding projections where supported.                                      |
| `data-pull`                 | Downloads the files listed in the R2 manifest into `static/data`, verifying each SHA-256.                                                           |
| `state-pull` / `state-push` | Restores / saves `.data/state` as `state/state.tar.gz` (not served by the Worker).                                                                  |

Add `--local` to use Wrangler's local bucket instead of R2. Local Workers preview: `vp run website#build`, `node apps/website/scripts/r2.ts sync --local`, `vp run cf:dev`.

Production `sync` uploads new immutable files with R2-validated SHA-256 checksums. Later syncs compare the local hash to that stored checksum without downloading the body. Older objects without a SHA-256 still get a byte-for-byte comparison and are not rewritten just to add a checksum.

On runs without a successful fresh snapshot, CI fetches the live manifest from R2 and restores only its immutable revision directory from GitHub Actions cache. `data-pull --reuse-local` rechecks each cached file against the manifest and downloads any missing or mismatched files. The mutable manifest and ingestion state are never cached.

**CI** (`.github/workflows/deploy.yml`, one run at a time): on push to `main` it downloads the published dataset, republishes derived assets offline, builds, runs `sync`, then `vp run cf:deploy`. Order matters: files before the manifest, manifest before the Worker, then `prune` and `verify-retention` only after deployment. The weekly schedule (and manual runs with `refresh`) restores ingestion state, starts a fresh retrieval or resumes an incomplete one, and saves state even when retrieval stops early. A failed or incomplete retrieval uses the last published dataset and fails the final health step after deployment, triggering subscribed GitHub Actions notifications. A published retrieval older than 14 days also fails that check on refresh runs; deploys without a refresh warn instead.

One-time setup:

1. Subscribe to Workers Paid; enable R2; `wrangler r2 bucket create pokemouille-data`.
2. Create an API token with **Workers Scripts: Edit** and **Workers R2 Storage: Edit** (dashboard → My Profile → API Tokens).
3. Add GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Seed R2 from a machine holding the current state, after `wrangler login`: `vp run website#build`, `node apps/website/scripts/r2.ts sync`, `node apps/website/scripts/r2.ts state-push`.

## GraphQL types and schema updates

Queries live in `tools/data/graphql/*.graphql`. Operation types are genuinely generated from the saved upstream schema, not hand-written source types. Refresh that schema only when needed; this consumes the same durable request budget:

```sh
vp run data:schema
vp run data:codegen
```

Schema acquisition writes an ignored local `schema.json` and updates committed `schema-revision.json`; generated operation types are also committed. Ordinary ingestion/publication need only the committed metadata/types, not the local introspection file. Query documents are normalized with GraphQL parsing/printing and schema identity ignores JSON whitespace, so formatting does not discard usable cached responses. Actual schema/query changes invalidate existing refresh compatibility: finish the current run first, or deliberately start `--fresh` while retaining the request ledger.

## Data semantics

`packages/pokemon-data` exports `resolvePokemon`, `validateSnapshot`, `buildSearchIndex`, and `getMainSeriesGames` with normalized JSON types. The module has no network, filesystem, or UI dependency. Treat loaded reference/detail objects as immutable; reference and learnset indexes are reused by object identity.

```ts
import { resolvePokemon } from "./packages/pokemon-data/src/index.ts";

const result = resolvePokemon(speciesRecord, references, {
  language: "fr",
  version: "platinum",
  form: "rotom-wash",
});
```

Supply objects loaded from the manifest's detail/reference files. Unsupported language, unknown game, or unrelated form identifiers are errors. `status: available` means introduced, **not** proven obtainable. Missing rows, unintroduced entities, unresolved evolution applicability, and unknown game-specific mechanics are distinct states. Physical/species scalars and detailed ability prose are labeled current/non-game-specific where no historical source exists.

Game-specific text falls back in language, never to another game. Japanese tries standard Japanese, then kana Japanese, then English. Evolution defaults do not establish historical applicability. DLC metadata attaches to base games without pretending empty expansion datasets are complete; side titles are not automatically selectable.
