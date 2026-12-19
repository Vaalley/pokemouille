<script lang="ts" module>
  import { createContext } from "svelte";
  import type { ResolvedPokemon } from "../../../../../packages/pokemon-data/src/index.ts";

  type GameAvailability = ReadonlyMap<string, ResolvedPokemon["status"]>;
  export type ReadGameAvailability = () => GameAvailability | null;
  export const [getRegisterGameAvailability, setRegisterGameAvailability] =
    createContext<(read: ReadGameAvailability | null) => void>();

  /**
   * The game the header selector currently shows, provided by `[lang]/+layout.svelte`.
   * `null` until the browser has loaded the games and resolved URL/preference context.
   */
  export const [getSelectedVersion, setSelectedVersion] = createContext<() => string | null>();
</script>

<script lang="ts">
  import { Select } from "bits-ui";
  import { onMount } from "svelte";
  import LanguageSwitcher from "./LanguageSwitcher.svelte";
  import PokemonIcon from "./PokemonIcon.svelte";
  import type { GameOption } from "../../../../../packages/pokemon-data/src/index.ts";
  import { DEFAULT_VERSION, readPreference, writePreference } from "../data/context.ts";
  import { localizeVersion } from "../i18n/pokemon.ts";
  import type { Language } from "../i18n/core.ts";
  import { t } from "../i18n/messages.ts";

  // National Dex numbers, ordered light then dark. Unmapped generations use text.
  const themePairs: Partial<Record<number, readonly [number, number]>> = {
    1: [25, 92], // Pikachu / Gastly
    2: [192, 197], // Sunflora / Umbreon
    3: [338, 337], // Solrock / Lunatone
    4: [466, 467], // Electivire / Magmortar
    5: [643, 644], // Reshiram / Zekrom
    6: [695, 709], // Heliolisk / Trevenant
    7: [791, 792], // Solgaleo / Lunala
    8: [894, 895], // Regieleki / Regidrago
    9: [936, 937], // Armarouge / Ceruledge
  };

  interface Props {
    lang: Language;
    games: GameOption[] | null;
    value: string | null;
    onchange: (version: string) => void;
    /** Distinguish an unavailable game list from one still loading. */
    error?: boolean;
    isPokemonDetail?: boolean;
    availability?: GameAvailability | null;
  }

  let { lang, games, value, onchange, error = false, isPokemonDetail = false, availability }: Props = $props();
  const descriptionId = $props.id();
  const gamesId = `${descriptionId}-games`;
  let expanded = $state(false);

  // Game options arrive in release order; retain that order inside each generation.
  const generations = $derived.by(() => {
    const groups: { generationId: number; games: GameOption[] }[] = [];
    const byGeneration: Record<number, GameOption[]> = {};
    for (const game of games ?? []) {
      const generationId = game.group.generationId;
      let members = byGeneration[generationId];
      if (!members) {
        members = byGeneration[generationId] = [];
        groups.push({ generationId, games: members });
      }
      members.push(game);
    }
    return groups;
  });

  const activeGame = $derived(games?.find((game) => game.version.identifier === value));
  const activeGeneration = $derived(activeGame?.group.generationId);
  const themePair = $derived(activeGeneration === undefined ? undefined : themePairs[activeGeneration]);
  const activeLabel = $derived(activeGame && localizeVersion(lang, activeGame.version));
  const items = $derived((games ?? []).map(({ version }) => ({
    value: version.identifier,
    label: localizeVersion(lang, version).text,
  })));

  $effect(() => {
    if (activeGame) {
      writePreference(`generation-${activeGame.group.generationId}`, activeGame.version.identifier);
    }
  });

  // Use the same destination for the availability cue and the click.
  const shortcuts = $derived(generations.map(({ generationId, games: members }) => {
    const remembered = readPreference(`generation-${generationId}`);
    const preferred = generationId === 1 ? "red" : DEFAULT_VERSION;
    const game =
      (generationId === activeGeneration ? activeGame : undefined) ??
      members.find((game) => game.version.identifier === remembered) ??
      members.find((game) => game.version.identifier === preferred) ??
      members[0];
    return { generationId, identifier: game.version.identifier };
  }));

  function description(status: ResolvedPokemon["status"] | undefined) {
    if (status === "available") return `${descriptionId}-available`;
    if (status === "not-introduced") return `${descriptionId}-missing`;
  }

  let light = $state(false);
  const themeSpecies = $derived(themePair?.[light ? 0 : 1]);
  let themeReady = $state(false);
  onMount(() => {
    light = document.documentElement.dataset.theme === "light";
    themeReady = true;
  });

  function toggleTheme() {
    light = !light;
    if (light) document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    writePreference("theme", light ? "light" : "dark");
  }
</script>

<div class={["game-selector", { "pokemon-detail": isPokemonDetail }]}>
  {#if value && activeGame && activeLabel}
    <button
      type="button"
      class="games-toggle"
      aria-expanded={expanded}
      aria-controls={gamesId}
      onclick={() => { expanded = !expanded; }}
    >
      <span class="visually-hidden">{t(lang, "game.label")}:</span>
      <span>{t(lang, "game.generationShort", { number: activeGame.group.generationId })}</span>
      <span aria-hidden="true">·</span>
      <span class="active-game" lang={activeLabel.fallback && activeLabel.sourceLanguageId === 9 ? "en" : undefined}>{activeLabel.text}</span>
      <span class="pixel-icon" data-icon={expanded ? "caret-up" : "caret-down"} aria-hidden="true"></span>
    </button>
    <div id={gamesId} class={["games", { expanded }]} role="group" aria-label={t(lang, "game.label")}>
      {#each shortcuts as { generationId, identifier } (generationId)}
        {const status = $derived(availability?.get(identifier))}
        <button
          type="button"
          aria-pressed={activeGeneration === generationId}
          data-availability={status}
          aria-describedby={description(status)}
          onclick={() => { if (identifier !== value) onchange(identifier); }}
        >{t(lang, "game.generationShort", { number: generationId })}</button>
      {/each}
      <Select.Root type="single" allowDeselect={false} {value} onValueChange={onchange} {items}>
        <Select.Trigger class="all-games">
          <span>{t(lang, "game.all")}</span>
          <span class="active-game" lang={activeLabel.fallback && activeLabel.sourceLanguageId === 9 ? "en" : undefined}>{activeLabel.text}</span>
          <span class="pixel-icon" data-icon="caret-down" aria-hidden="true"></span>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content class="game-options" collisionPadding={8} sideOffset={4} preventScroll>
            <Select.Viewport>
              {#each generations as { generationId, games: members } (generationId)}
                <Select.Group>
                  <Select.GroupHeading>{t(lang, "game.generation", { number: generationId })}</Select.GroupHeading>
                  {#each members as { version } (version.identifier)}
                    {const label = $derived(localizeVersion(lang, version))}
                    {const status = $derived(availability?.get(version.identifier))}
                    <Select.Item value={version.identifier} label={label.text} aria-describedby={description(status)}>
                      <span lang={label.fallback && label.sourceLanguageId === 9 ? "en" : undefined}>{label.text}</span>
                    </Select.Item>
                  {/each}
                </Select.Group>
              {/each}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
    {#if availability}
      <span hidden id={`${descriptionId}-available`}>{t(lang, "game.introduced")}</span>
      <span hidden id={`${descriptionId}-missing`}>{t(lang, "game.dataMissing")}</span>
    {/if}
  {:else if error}
    <p role="alert">{t(lang, "game.error")}</p>
  {:else}
    <p role="status">{t(lang, "game.loading")}</p>
  {/if}
  <LanguageSwitcher {lang} />
  {#if themeReady}
    <button type="button" class={["theme-toggle", { "has-icon": themeSpecies !== undefined }]}
      aria-label={t(lang, "theme.lightMode")} title={t(lang, "theme.lightMode")} aria-pressed={light}
      onclick={toggleTheme}>
      {#if themeSpecies !== undefined}
        <PokemonIcon speciesId={themeSpecies} />
      {:else}
        {t(lang, light ? "theme.light" : "theme.dark")}
      {/if}
    </button>
  {/if}
</div>

<style>
  .game-selector {
    display: grid;
    grid-template-columns: minmax(0, 1fr) repeat(2, max-content);
    align-items: start;
    column-gap: 0.5rem;
    padding-block: 0.25rem;
  }

  .game-selector > :global(.language-selector) {
    grid-column: 2;
    grid-row: 1;
  }

  .theme-toggle {
    grid-column: 3;
    grid-row: 1;
  }

  .theme-toggle.has-icon {
    justify-content: center;
    padding: 0;
  }

  .games {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  button,
  .games :global(.all-games) {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2rem;
    padding: 0.125rem 0.625rem;
    border-width: 2px;
    border-radius: 0;
    font-family: var(--font-display);
    font-size: 0.875rem;
    line-height: 1.25;
    cursor: pointer;
  }

  .games :global(.all-games) {
    flex-wrap: wrap;
    align-content: center;
    max-width: 100%;
    text-align: start;
  }

  .active-game {
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  :global(.game-options) {
    --data-rule: 2px;
    border-width: 2px;
    border-radius: 0;
    min-width: min(16rem, calc(100vw - 1rem));
    max-width: calc(100vw - 1rem);
    max-height: min(24rem, var(--bits-floating-available-height, calc(100dvh - 2rem)));
    overflow-wrap: anywhere;
  }

  :global(.game-options [data-select-group-label]) {
    font-family: var(--font-display);
    font-weight: 400;
  }

  :global(.game-options [data-select-item][data-selected]::after) {
    content: none;
  }

  .games > button[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-soft);
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .pokemon-detail .games > button:not([data-availability="available"], [data-availability="not-introduced"]) {
    border-color: transparent;
  }

  button[data-availability="not-introduced"] {
    border-style: dashed;
  }

  .games-toggle {
    display: none;
  }

  @media (max-width: 48rem) {
    .game-selector {
      align-items: center;
    }

    .games-toggle {
      display: flex;
      justify-content: center;
      width: 100%;
      padding-inline: 0.25rem;
      gap: 0.25rem;
      white-space: nowrap;
      border: 0;
      background: transparent;
    }

    .games-toggle .active-game {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .games {
      display: none;
    }

    .games.expanded {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 4.25rem), 1fr));
      margin-block-start: 0.25rem;
    }

    .games > button {
      justify-content: center;
      padding-inline: 0.25rem;
      overflow-wrap: anywhere;
    }

    .games :global(.all-games) {
      grid-column: 1 / -1;
      justify-content: center;
    }
  }

  p {
    margin: 0;
    padding: 0.375rem 0.625rem;
    font-size: 0.875rem;
  }
</style>
