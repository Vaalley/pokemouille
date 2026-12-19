<script lang="ts">
  import { resolve } from "$app/paths";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { Popover } from "bits-ui";
  import { SvelteMap } from "svelte/reactivity";
  import { localize } from "../../../../../../packages/pokemon-data/src/localization.ts";
  import type {
    EvolutionChainProjection,
    EvolutionMethod,
    LocalizedText,
    NamedResource,
    PokemonReferences,
  } from "../../../../../../packages/pokemon-data/src/index.ts";
  import { pokemonHref } from "#lib/data/context.ts";
  import { evolutionTree } from "#lib/data/evolution-tree.ts";
  import type { EvolutionForm, EvolutionTreeNode } from "#lib/data/evolution-tree.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { messageKey, t, versionGroupName } from "#lib/i18n/pokemon.ts";
  import { t as evolutionText } from "#lib/i18n/evolution.ts";
  import PokemonIcon from "../PokemonIcon.svelte";
  import ItemLink from "../ItemLink.svelte";
  import MoveIcon from "../MoveIcon.svelte";
  import TypeBadge from "../TypeBadge.svelte";
  import Localized from "./Localized.svelte";

  let {
    lang,
    chain,
    loading,
    failed,
    onretry,
    forms,
    hasChain,
    speciesId,
    formId,
    version,
    generationId,
    game,
    references,
    embedded = false,
    methodsOpen = false,
  }: {
    lang: Language;
    chain: Pick<EvolutionChainProjection, "nodes" | "applicability"> | null;
    loading: boolean;
    failed: boolean;
    onretry?: () => void;
    /** Forms named by the chain's evolution conditions, keyed by form ID. */
    forms: Record<number, EvolutionForm>;
    /** Whether the species record names an evolution chain at all. */
    hasChain: boolean;
    speciesId: number;
    /** Form shown on this page; null when the form could not be resolved. */
    formId: number | null;
    version: string;
    /** Generation of the selected game. */
    generationId: number;
    game: string;
    references: Pick<PokemonReferences, "evolutionTriggers" | "versionGroups" | "versions" | "items" | "types"> & {
      moves: Pick<PokemonReferences["moves"][number], "id" | "identifier" | "names" | "typeId">[];
    };
    /** Item pages embed the same chain/condition renderer beneath their own section heading. */
    embedded?: boolean;
    methodsOpen?: boolean;
  } = $props();
  const id = $props.id();

  const roots = $derived(chain ? evolutionTree(chain, forms) : []);
  const versionGroupId = $derived(references.versions.find((row) => row.identifier === version)?.versionGroupId);
  const methodSelections = new SvelteMap<string, { version: string; id: number }>();

  function selectedMethod(node: EvolutionTreeNode) {
    const saved = methodSelections.get(node.key);
    return (saved?.version === version ? node.methods.find((method) => method.id === saved.id) : undefined)
      ?? node.methods.find((method) => method.versionGroupId === versionGroupId)
      ?? node.methods.find((method) => method.isDefault)
      ?? node.methods[0];
  }

  function triggerName(method: EvolutionMethod) {
    const trigger = references.evolutionTriggers.find((row) => row.id === method.triggerId);
    return localize(trigger?.names ?? [], lang, trigger?.identifier ?? String(method.triggerId));
  }

  function methodProvenance(method: EvolutionMethod) {
    return method.versionGroupId === null
      ? t(lang, "evolution.noGame")
      : t(lang, "evolution.recordedFor", {
          games: versionGroupName(lang, references.versions, method.versionGroupId),
        });
  }
  // A variety with its own card is "this page" there; every other form of the species
  // (default, cosmetic, or without a card) marks the species card.
  const currentKey = $derived.by(() => {
    const formKey = `${speciesId}:${formId}`;
    const hasCard = (nodes: EvolutionTreeNode[]): boolean =>
      nodes.some((node) => node.key === formKey || hasCard(node.children));
    return formId !== null && hasCard(roots) ? formKey : String(speciesId);
  });
  function introducedGeneration(node: EvolutionTreeNode): number {
    const group = node.form?.versionGroupId;
    const formGeneration = references.versionGroups.find((row) => row.id === group)?.generationId;
    return Math.max(node.generationId, formGeneration ?? 0);
  }

  // Source condition columns that hold IDs of reference resources we can name.
  const RESOURCE_CONDITIONS: Record<string, "items" | "moves" | "types"> = {
    evolution_item_id: "items",
    held_item_id: "items",
    item_id: "items",
    trigger_item_id: "items",
    known_move_id: "moves",
    used_move_id: "moves",
    known_move_type_id: "types",
    party_type_id: "types",
  };
  // Enumerated source values with translated labels, keyed by message-key prefix.
  const ENUM_CONDITIONS: Record<string, string> = {
    time_of_day: "evolution.time",
    gender_id: "evolution.gender",
    relative_physical_stats: "evolution.physical",
  };

  interface Condition {
    key: string;
    label: string | null;
    value: LocalizedText | string;
    code: boolean;
    item?: NamedResource;
    move?: { typeId: number | null | undefined };
    typeId?: number;
  }

  function conditions(method: EvolutionMethod): Condition[] {
    const rows: Condition[] = [];
    for (const [key, raw] of Object.entries(method.conditions)) {
      if (raw === null || raw === "" || raw === false) continue;
      const labelKey = messageKey(`condition.${key}`);
      const label = labelKey ? t(lang, labelKey) : null;
      let value: Condition["value"] = raw === true ? t(lang, "value.yes") : String(raw);
      const resource = RESOURCE_CONDITIONS[key];
      const enumPrefix = ENUM_CONDITIONS[key];
      let item: NamedResource | undefined;
      let move: Condition["move"];
      let typeId: number | undefined;
      if (resource && typeof raw === "number") {
        const row = references[resource].find((entry) => entry.id === raw);
        if (resource === "items") item = row;
        if (resource === "types") typeId = raw;
        if (resource === "moves") {
          move = {
            typeId: row && "typeId" in row && typeof row.typeId === "number" ? row.typeId : undefined,
          };
        }
        value = row
          ? localize(row.names, lang, row.identifier)
          : t(lang, "value.id", { id: raw });
      } else if (enumPrefix) {
        const enumKey = messageKey(`${enumPrefix}.${raw}`);
        if (enumKey) value = t(lang, enumKey);
      } else if (key === "party_species_id" || key === "trade_species_id") {
        const node = chain?.nodes.find((entry) => entry.speciesId === raw);
        value = node
          ? localize(node.names, lang, node.identifier)
          : t(lang, "value.id", { id: String(raw) });
      } else if (key === "evolved_pokemon_form_id" || key === "required_pokemon_form_id") {
        value = (typeof raw === "number" ? forms[raw]?.name : undefined) ??
          t(lang, "evolution.form", { id: String(raw) });
      } else if (key === "percentage_chance") {
        value = t(lang, "evolution.percent", { value: String(raw) });
      }
      rows.push({ key, label, value, item, move, typeId, code: key === "condition_expression" });
    }
    return rows;
  }
</script>

{#snippet methodLabel(count: number)}
  <span class="method-toggle">
    <span class="pixel-icon" data-icon="chevron-right" aria-hidden="true"></span>
    {t(lang, "evolution.methods")}
    {#if count > 1}<span class="method-count">{count}</span>{/if}
  </span>
{/snippet}

{#snippet methodContent(node: EvolutionTreeNode, method: EvolutionMethod)}
  <div class="method">
    {#if node.methods.length > 1}
      <label class="picker">
        <span class="visually-hidden">{evolutionText(lang, "chooseMethod")}</span>
        <select
          bind:value={
            () => method.id,
            (id) => methodSelections.set(node.key, { version, id })
          }
        >
          {#each node.methods as option, index (option.id)}
            <option value={option.id}>{index + 1} · {methodProvenance(option)}</option>
          {/each}
        </select>
      </label>
    {/if}
    <strong><Localized text={triggerName(method)} /></strong>
    {@render requirements(method)}
  </div>
{/snippet}

{#snippet methodList(node: EvolutionTreeNode, method: EvolutionMethod, name: LocalizedText)}
  {#if embedded}
    <details class="methods" open={methodsOpen}>
      <summary class="custom-marker">{@render methodLabel(node.methods.length)}</summary>
      {@render methodContent(node, method)}
    </details>
  {:else}
    <div class="methods">
      <Popover.Root>
        <Popover.Trigger class="method-trigger">
          {@render methodLabel(node.methods.length)}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            class="evolution-method-popover"
            aria-label={`${t(lang, "evolution.methods")} · ${name.text}`}
            align="start"
            sideOffset={4}
            collisionPadding={8}
          >
            <div class="method-heading">
              <strong><Localized text={name} /></strong>
              <Popover.Close>{t(lang, "facts.close")}</Popover.Close>
            </div>
            {@render methodContent(node, method)}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  {/if}
{/snippet}

{#snippet requirements(method: EvolutionMethod)}
  {const rows = $derived(conditions(method))}
  {#if rows.length}
    {#if rows.length > 1}<p class="visually-hidden">{evolutionText(lang, "requirements")}</p>{/if}
    <dl class="conditions">
      {#each rows as row (row.key)}
        <div class="condition">
          <dt>{#if row.label}{row.label}{:else}<code>{row.key}</code>{/if}</dt>
          <dd>
            {#if row.item}
              <ItemLink item={row.item} {lang} {version} />
            {:else if row.typeId && typeof row.value !== "string"}
              <TypeBadge typeId={row.typeId} name={row.value} />
            {:else if row.move}
              <MoveIcon typeId={row.move.typeId} />
              {#if typeof row.value === "string"}{row.value}{:else}<Localized text={row.value} />{/if}
            {:else if typeof row.value !== "string"}
              <Localized text={row.value} />
            {:else if row.code}
              <code>{row.value}</code>
            {:else}
              {row.value}
            {/if}
          </dd>
        </div>
      {/each}
    </dl>
  {/if}
{/snippet}

{#snippet branch(nodes: EvolutionTreeNode[])}
  <ul class={["branches", { fan: nodes.length > 3 && nodes.every((node) => node.children.length === 0) }]}>
    {#each nodes as node (node.key)}
      {const name = $derived(node.form?.name ?? localize(node.names, lang, node.identifier))}
      {const current = $derived(node.key === currentKey)}
      {const notIntroduced = $derived(introducedGeneration(node) > generationId)}
      {const method = $derived(selectedMethod(node))}
      <li class="branch">
        <article class={["card", { current, "not-introduced": notIntroduced }]}>
          {#snippet identity()}
            <PokemonIcon speciesId={node.speciesId} />
            <span class="identity-text">
              <span class="dex"><span class="visually-hidden">{evolutionText(lang, "dex")} </span>#{String(node.speciesId).padStart(4, "0")}</span>
              <span class="name"><Localized text={name} /></span>
              {#if notIntroduced}<span class="badge">{t(lang, "evolution.notIntroduced", { game })}</span>{/if}
            </span>
          {/snippet}
          {#if current}
            <div class="identity" aria-current="page">{@render identity()}</div>
          {:else}
            <a
              class="identity"
              href={resolve(
                pokemonHref(lang, node.speciesId, {
                  version,
                  form: node.form?.identifier ?? null,
                }).slice(1) as PathnameWithSearchOrHash,
              )}
            >{@render identity()}</a>
          {/if}
          {#if method}
            {@render methodList(node, method, name)}
          {/if}
        </article>
        {#if node.children.length}
          {@render branch(node.children)}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<section class={{ embedded }} aria-labelledby={`${id}-heading`}>
  {#if embedded}
    <h3 id={`${id}-heading`} class="visually-hidden">{t(lang, "evolution.heading")}</h3>
  {:else}
    <h2 id={`${id}-heading`}>{t(lang, "evolution.heading")}</h2>
  {/if}
  {#if loading}
    <p role="status">{t(lang, "evolution.loading")}</p>
  {:else if failed}
    <p role="alert">{t(lang, "evolution.error")}</p>
    {#if onretry}<button type="button" onclick={onretry}>{t(lang, "state.retry")}</button>{/if}
  {:else if chain}
    {#key currentKey}
      {@render branch(roots)}
    {/key}
  {:else if hasChain}
    <p>{t(lang, "evolution.missing")}</p>
  {:else}
    <p>{t(lang, "evolution.none")}</p>
  {/if}
</section>

<style>
  section {
    min-width: 0;
    container: evolution / inline-size;
  }

  .branches {
    display: grid;
    gap: 0.75rem;
    list-style: none;
    padding: 0;
    margin: 0.75rem 0 0;
    min-width: 0;
  }
  .branch {
    position: relative;
    min-width: 0;
  }
  /* Each child owns its connector; a list-wide border would trail below
     the last child and cannot follow branches that wrap into grid rows. */
  .branch > .branches {
    margin-block-start: 0;
    margin-inline-start: 0.75rem;
    padding-block-start: 0.75rem;
    padding-inline-start: 1rem;
  }
  .branch > .branches > .branch::before {
    content: "";
    position: absolute;
    top: -0.75rem;
    bottom: -0.75rem;
    left: -1rem;
    border-left: var(--border-width) solid var(--border-strong);
  }
  .branch > .branches > .branch:last-child::before {
    bottom: auto;
    height: 2.75rem;
  }
  .branch > .branches > .branch::after {
    content: "";
    position: absolute;
    top: 2rem;
    left: -1rem;
    width: 1rem;
    border-top: var(--border-width) solid var(--border-strong);
  }
  .card {
    min-width: 0;
    max-width: 24rem;
    border: var(--border-width) solid var(--border-strong);
    border-radius: 0;
    overflow-wrap: anywhere;
  }
  .card.not-introduced { border-style: dashed; }
  .card.current {
    border-color: var(--page-text);
  }
  .identity {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    min-height: 4rem;
    padding: 0.5rem 0.625rem;
    color: var(--page-text);
    text-decoration: none;
  }
  a.identity:is(:hover, :focus-visible),
  .current .identity {
    background: var(--surface-inset, var(--surface-muted));
  }
  a.identity:focus-visible {
    outline: var(--border-width) solid var(--focus-ring);
    outline-offset: -2px;
  }
  .identity-text { display: grid; min-width: 0; gap: 0.125rem; }
  .name { font: 1rem / 1.2 var(--font-display); }
  .dex {
    display: block;
    font-size: var(--data-label-size);
    color: var(--muted);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .badge {
    display: block;
    margin: 0.25rem 0 0;
    font-size: var(--data-label-size);
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .methods {
    border-block-start: var(--border-width) solid var(--border);
  }
  .methods summary {
    display: block;
    cursor: pointer;
    list-style: none;
  }
  .methods summary::-webkit-details-marker { display: none; }
  .methods :global(.method-trigger) {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    cursor: pointer;
    text-align: start;
  }
  .method-toggle {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    padding: 0.5rem 0.625rem;
    color: var(--muted);
    font: 1rem / 1.2 var(--font-display);
  }
  .methods[open] .pixel-icon,
  .methods :global(.method-trigger[aria-expanded="true"] .pixel-icon) { rotate: 90deg; }
  .methods[open] .method-toggle,
  .methods :global(.method-trigger[aria-expanded="true"] .method-toggle) {
    background: var(--surface-muted);
    color: var(--page-text);
  }
  @media (hover: hover) {
    .methods > summary:hover .method-toggle {
      background: color-mix(in srgb, var(--surface-muted), var(--page-text) 8%);
      color: var(--page-text);
    }
  }
  .methods summary:focus-visible {
    outline: var(--border-width) solid var(--focus-ring);
    outline-offset: -2px;
  }
  .method-count {
    border: var(--border-width) solid var(--border);
    background: var(--surface);
    padding: 0.125rem 0.375rem;
    color: var(--muted);
    font-size: var(--data-label-size);
    margin-inline-start: auto;
  }
  .method {
    padding: 0.625rem;
    border-block-start: var(--border-width) solid var(--border);
    font-size: 0.875rem;
  }
  :global(.evolution-method-popover) {
    z-index: 60;
    width: min(22rem, calc(100vw - 1rem));
    max-height: var(--bits-floating-available-height, calc(100dvh - 1rem));
    overflow: auto;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface);
    color: var(--page-text);
    box-shadow: var(--popover-shadow);
    overflow-wrap: anywhere;
  }
  .method-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.5rem 0.625rem;
    background: var(--surface-muted);
    font: 1rem / 1.25 var(--font-display);
  }
  .method-heading :global(button) { min-height: 2rem; }
  .picker { display: block; margin-block-end: 0.625rem; }
  .picker select {
    width: 100%;
    min-height: 2.75rem;
    padding-inline: 0.375rem;
    border: var(--border-width) solid var(--border-strong);
    border-radius: 0;
    background: var(--surface);
    color: var(--page-text);
    font: inherit;
  }
  .conditions { margin: 0.5rem 0 0; }
  .condition {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.5rem;
    border-block-start: var(--border-width) solid var(--border);
  }
  .condition:nth-child(odd) { background: var(--surface-muted); }
  .condition dt { color: var(--muted); font-size: var(--data-label-size); }
  .condition dd {
    min-width: 0;
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  code {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  /* Use the component's available width, including when embedded on item pages.
     A parent occupies one column; its children stay grouped in the next. */
  @container evolution (min-width: 56rem) {
    .branch {
      display: grid;
      grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
      align-items: start;
      column-gap: 1.5rem;
    }
    .card { max-width: none; }
    .branch > .branches {
      position: relative;
      margin: 0;
      padding: 0;
    }
    .branch > .branches::before {
      content: "";
      position: absolute;
      top: 2rem;
      left: -1.5rem;
      width: 1.5rem;
      border-top: var(--border-width) solid var(--border-strong);
    }
    .branch > .branches > .branch::before {
      top: -0.75rem;
      bottom: -0.75rem;
      left: -0.75rem;
      height: auto;
    }
    .branch > .branches > .branch:first-child::before { top: 2rem; }
    .branch > .branches > .branch:last-child::before {
      bottom: calc(100% - 2rem);
      height: auto;
    }
    .branch > .branches > .branch::after {
      top: 2rem;
      left: -0.75rem;
      width: 0.75rem;
    }
  }
  /* Large sets of final evolutions are siblings, not successive stages.
     One stem and a shared rail connect the parent to the entire sibling grid. */
  @container evolution (min-width: 36rem) {
    .branch:has(> .fan) { display: block; }
    .branch:has(> .fan) > .card {
      width: 14rem;
      max-width: 100%;
      margin-inline: auto;
    }
    .branch > .branches.fan {
      position: relative;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      gap: 1rem;
      margin: 1.5rem 0 0;
      padding: 1rem 0 0;
      border-block-start: var(--border-width) solid var(--border-strong);
    }
    .branch > .fan::before {
      content: "";
      position: absolute;
      top: -1.5rem;
      left: 50%;
      width: 0;
      height: 1.5rem;
      border: none;
      border-inline-start: var(--border-width) solid var(--border-strong);
    }
    .branch > .fan > .branch { display: block; }
    .branch > .fan > .branch::before,
    .branch > .fan > .branch::after { content: none; }
    .fan .card { max-width: none; }
  }
  @container evolution (min-width: 56rem) {
    .branch > .branches.fan { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @container evolution (min-width: 68rem) {
    .branch > .branches.fan { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  @media (max-width: 30rem) {
    .card {
      max-width: none;
    }
    .branch > .branches {
      margin-left: 0.35rem;
      padding-left: 0.65rem;
    }
    .branch > .branches > .branch::before,
    .branch > .branches > .branch::after {
      left: -0.65rem;
    }
    .branch > .branches > .branch::after {
      width: 0.65rem;
    }
  }
</style>
