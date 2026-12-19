<script lang="ts">
  import { Button } from "bits-ui";
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { introductionStatus } from "../../../../../../../packages/pokemon-data/src/index.ts";
  import type { EvolutionChainProjection, GameOption } from "../../../../../../../packages/pokemon-data/src/index.ts";
  import { getRegisterGameAvailability } from "#lib/components/GameSelector.svelte";
  import Abilities from "#lib/components/pokemon/Abilities.svelte";
  import Dex from "#lib/components/pokemon/Dex.svelte";
  import Encounters from "#lib/components/pokemon/Encounters.svelte";
  import Evolution from "#lib/components/pokemon/Evolution.svelte";
  import Facts from "#lib/components/pokemon/Facts.svelte";
  import FormSelector from "#lib/components/pokemon/FormSelector.svelte";
  import History from "#lib/components/pokemon/History.svelte";
  import Identity from "#lib/components/pokemon/Identity.svelte";
  import Learnset from "#lib/components/pokemon/Learnset.svelte";
  import Sprites from "#lib/components/pokemon/Sprites.svelte";
  import Stats from "#lib/components/pokemon/Stats.svelte";
  import Types from "#lib/components/pokemon/Types.svelte";
  import {
    DEFAULT_VERSION,
    pokemonHref,
    readPreference,
    resolveContext,
  } from "#lib/data/context.ts";
  import { DataError, getEvolutionChain, getGames } from "#lib/data/loader.ts";
  import { loadPokemonData, resolvePokemonView } from "#lib/data/pokemon.ts";
  import type { PokemonData, PokemonView } from "#lib/data/pokemon.ts";
  import { t, versionGroupName, versionName } from "#lib/i18n/pokemon.ts";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const lang = $derived(data.lang);

  // Context-free paths from `pokemonHref` → base-resolved hrefs.
  function href(path: string) {
    return resolve(path.slice(1) as PathnameWithSearchOrHash);
  }

  // Games and the saved preference exist only in the browser: until they load, every
  // game-dependent panel stays in an explicit loading state (also in prerendered HTML).
  let games = $state<GameOption[] | null>(null);
  let gamesError = $state<unknown>(null);
  let mounted = $state(false);
  function loadGames() {
    gamesError = null;
    getGames().then(
      (loaded) => {
        games = loaded;
      },
      (cause: unknown) => {
        gamesError = cause;
      },
    );
  }
  onMount(() => {
    mounted = true;
    loadGames();
  });

  // All context lives in the URL, so Back/Forward and game/form changes re-derive it.
  const context = $derived(
    games
      ? resolveContext({
          url: page.url,
          language: lang,
          games,
          savedVersion: readPreference("version"),
        })
      : null,
  );

  let details = $state.raw<PokemonData | null>(null);
  let failure = $state<unknown>(null);
  let attempt = $state(0);
  $effect(() => {
    const speciesId = data.speciesId;
    void attempt;
    if (!mounted) return;
    let active = true;
    details = null;
    failure = null;
    loadPokemonData(speciesId).then(
      (loaded) => {
        if (active) details = loaded;
      },
      (cause: unknown) => {
        if (active) failure = cause;
      },
    );
    return () => { active = false; };
  });

  // Resolution waits for context, but downloading the inputs does not.
  const resolved = $derived.by((): { view: PokemonView | null; failure: unknown } => {
    if (!details || details.record.id !== data.speciesId || !context)
      return { view: null, failure: null };
    try {
      return { view: resolvePokemonView(details, context), failure: null };
    } catch (cause) {
      return { view: null, failure: cause };
    }
  });
  const view = $derived(resolved.view);
  const registerAvailability = getRegisterGameAvailability();
  const availability = $derived.by(() => {
    if (!view || !games) return null;
    const { record, references, pokemon } = view;
    const variety = record.varieties.find(({ id }) => id === pokemon.pokemonId);
    const groupId = variety?.forms.find(({ id }) => id === pokemon.formId)?.versionGroupId;
    const order = references.versionGroups.find(({ id }) => id === groupId)?.order;
    return new Map(games.map(({ version, group }) => [
      version.identifier,
      introductionStatus(record.generationId, order, group),
    ]));
  });
  onMount(() => {
    registerAvailability(() => availability);
    return () => registerAvailability(null);
  });

  let chain = $state.raw<EvolutionChainProjection | null>(null);
  let evolutionLoading = $state(true);
  let evolutionFailure = $state(false);
  let evolutionAttempt = $state(0);
  $effect(() => {
    const chainId = data.evolutionChainId;
    void attempt;
    void evolutionAttempt;
    if (!mounted) return;
    let active = true;
    chain = null;
    evolutionLoading = true;
    evolutionFailure = false;
    (chainId === null ? Promise.resolve(null) : getEvolutionChain(chainId)).then(
      (loaded) => {
        if (!active) return;
        chain = loaded;
        evolutionLoading = false;
      },
      () => {
        if (!active) return;
        evolutionFailure = true;
        evolutionLoading = false;
      },
    );
    return () => { active = false; };
  });

  function retry() {
    if (gamesError) loadGames();
    else attempt += 1;
  }

  const pokemon = $derived(view?.pokemon ?? null);
  const identityKey = $derived(
    `${(page.shallow?.url ?? page.url).pathname}:${mounted ? (page.shallow?.url ?? page.url).searchParams.get("form") ?? "" : ""}`,
  );
  const game = $derived(
    context ? games?.find((option) => option.version.identifier === context.version) : undefined,
  );
  const gameName = $derived(game ? versionName(lang, game.version) : (context?.version ?? ""));
  const groupName = $derived(
    view && pokemon
      ? versionGroupName(lang, view.references.versions, pokemon.context.versionGroupId)
      : "",
  );
  const defaultForm = $derived(
    view?.record.varieties
      .find((variety) => variety.isDefault)
      ?.forms.find((form) => form.isDefault)?.identifier ?? null,
  );
  const selectedForm = $derived(pokemon?.forms.find((form) => form.id === pokemon.formId) ?? null);
  const isDefaultForm = $derived(!selectedForm || selectedForm.identifier === defaultForm);
  // Not introduced / unknown: offer the game that introduced the shown form, else Scarlet.
  const alternative = $derived.by(() => {
    if (!view || !pokemon || pokemon.status === "available" || !games) return null;
    const introducedIn = view.record.varieties
      .flatMap((variety) => variety.forms)
      .find((form) => form.id === pokemon.formId)?.versionGroupId;
    const target =
      games.find((option) => option.group.id === introducedIn) ??
      games.find((option) => option.version.identifier === DEFAULT_VERSION);
    return target && target.version.identifier !== pokemon.context.version ? target : null;
  });

  const errorMessage = $derived.by(() => {
    const cause = resolved.failure ?? failure ?? gamesError;
    if (cause === null) return null;
    if (!(cause instanceof DataError)) return t(lang, "state.error.unknown");
    if (cause.kind === "network") return t(lang, "state.error.network");
    if (cause.kind === "not-found") return t(lang, "state.error.notFound");
    return context?.form
      ? t(lang, "state.error.invalidForm", { form: context.form })
      : t(lang, "state.error.invalid");
  });

  function formHref(identifier: string) {
    return href(pokemonHref(lang, data.speciesId, {
      version: context?.version ?? null,
      form: identifier === defaultForm ? null : identifier,
    }));
  }

  const neighbours = $derived([
    { key: "identity.previous", entry: data.previous },
    { key: "identity.next", entry: data.next },
  ] as const);
</script>

<svelte:head>
  <title>{t(lang, "meta.title", { name: data.name.text, number: data.speciesId })}</title>
  <meta
    name="description"
    content={data.genus
      ? t(lang, "meta.descriptionGenus", {
          name: data.name.text,
          number: data.speciesId,
          genus: data.genus.text,
          generation: data.generationId,
        })
      : t(lang, "meta.description", {
          name: data.name.text,
          number: data.speciesId,
          generation: data.generationId,
        })}
  />
</svelte:head>

<article id="pokemon-overview" tabindex="-1">
  <nav aria-label={t(lang, "identity.adjacent")}>
    <ul>
      {#each neighbours as { key, entry } (key)}
        {#if entry}
          <li>
            <a
              rel={key === "identity.next" ? "next" : "prev"}
              href={href(pokemonHref(lang, entry.speciesId, {
                version: context?.version ?? (mounted ? page.url.searchParams.get("version") : null),
                form: null,
              }))}
              >{t(lang, key, { number: entry.speciesId, name: entry.name.text })}</a
            >
          </li>
        {/if}
      {/each}
    </ul>
  </nav>

  <Identity
    {lang}
    {pokemon}
    {identityKey}
    speciesId={data.speciesId}
    name={data.name}
    genus={data.genus}
    generationId={data.generationId}
    isLegendary={data.isLegendary}
    isMythical={data.isMythical}
    formName={pokemon && !isDefaultForm ? pokemon.name : null}
    artwork={pokemon ? pokemon.media.artwork : undefined}
    game={gameName}
  >
    {#snippet types()}
      {#if view && pokemon}
        <Types {lang} types={pokemon.types} generationId={pokemon.context.generationId} referenceTypes={view.references.types} />
      {/if}
    {/snippet}
    {#snippet stats()}
      {#if pokemon && game}
        <div id="pokemon-stats" tabindex="-1">
          <Stats {lang} stats={pokemon.stats} mechanicsGame={{ generationId: pokemon.context.generationId, versionGroup: game.group.identifier }} />
        </div>
      {/if}
    {/snippet}
    {#snippet abilities()}
      {#if pokemon}
        <div id="pokemon-abilities" tabindex="-1">
          <Abilities {lang} abilities={pokemon.abilities} versionGroupId={pokemon.context.versionGroupId} />
        </div>
      {/if}
    {/snippet}
    {#snippet calculations()}
      {#if pokemon && game}
        <Facts {lang} speciesFacts={pokemon.speciesFacts} game={gameName} mechanicsGame={{ generationId: pokemon.context.generationId, versionGroup: game.group.identifier }} />
      {/if}
    {/snippet}
    {#snippet form()}
      {#if view && pokemon && pokemon.forms.length > 1 && selectedForm}
        <FormSelector {lang} forms={pokemon.forms} varieties={view.record.varieties} selected={selectedForm.identifier} hrefFor={formHref} />
      {/if}
    {/snippet}
  </Identity>
  {#if context?.rejectedVersion}
    <p class="note">
      {t(lang, "context.rejected", { version: context.rejectedVersion, game: gameName })}
      <a href={href(pokemonHref(lang, data.speciesId, context))}
        >{t(lang, "context.rejectedLink", { game: gameName })}</a
      >
    </p>
  {/if}

  <div aria-live="polite">
    {#if errorMessage}
      <div>
        <h2>{t(lang, "state.errorHeading")}</h2>
        <p>{errorMessage}</p>
        <p>
          <Button.Root type="button" onclick={retry}>{t(lang, "state.retry")}</Button.Root>
          {#if context?.form}
            <a
              href={href(pokemonHref(lang, data.speciesId, { version: context.version, form: null }))}
              >{t(lang, "state.defaultForm")}</a
            >
          {/if}
        </p>
      </div>
    {:else if !games}
      <p>{t(lang, "state.loadingGames")}</p>
    {:else if !view}
      <p>{t(lang, "state.loading", { game: gameName })}</p>
    {:else if pokemon && pokemon.status !== "available"}
      <p>
        {t(lang, pokemon.status === "not-introduced" ? "status.notIntroduced" : "status.unknown", {
          name: pokemon.name.text,
          game: gameName,
        })}
      </p>
    {/if}
  </div>

  {#if view && pokemon && context && game}
    {#if pokemon.status !== "available"}
      <ul>
        {#if alternative}
          <li>
            <a
              href={href(
                pokemonHref(lang, data.speciesId, {
                  version: alternative.version.identifier,
                  form: context.form,
                }),
              )}>{t(lang, "status.alternative", { game: versionName(lang, alternative.version) })}</a
            >
          </li>
        {/if}
        {#if !isDefaultForm}
          <li>
            <a
              href={href(
                pokemonHref(lang, data.speciesId, { version: context.version, form: null }),
              )}>{t(lang, "state.defaultForm")}</a
            >
          </li>
        {/if}
      </ul>
    {/if}

    <div class="detail-columns">
      <div class="detail-column detail-column--main">
        <div id="pokemon-evolution" tabindex="-1">
          <Evolution
            {lang}
            {chain}
            loading={evolutionLoading}
            failed={evolutionFailure}
            onretry={() => { evolutionAttempt += 1; }}
            forms={data.evolutionForms}
            hasChain={view.record.evolutionChainId !== null}
            speciesId={data.speciesId}
            formId={pokemon.formId}
            version={context.version}
            generationId={pokemon.context.generationId}
            game={gameName}
            references={view.references}
          />
        </div>
        <div id="pokemon-moves" tabindex="-1">
          <Learnset
            {lang}
            learnset={pokemon.learnset}
            games={groupName}
            versionGroupId={pokemon.context.versionGroupId}
            referenceMoves={view.references.moves}
          />
        </div>
      </div>
      <div class="detail-column">
        <div id="pokemon-dex" tabindex="-1">
          <Dex {lang} flavorText={pokemon.flavorText} flavorTexts={view.record.flavorTexts} references={view.references} versionId={pokemon.context.versionId} />
        </div>
        <div id="pokemon-sprites" tabindex="-1">
          {#key pokemon.pokemonId}
            <Sprites {lang} name={pokemon.name.text} sprites={pokemon.media.sprites} versions={view.references.versions} versionGroups={view.references.versionGroups} />
          {/key}
        </div>
        <div id="pokemon-history" tabindex="-1">
          <History {lang} record={view.record} references={view.references} form={context.form ?? undefined} />
        </div>
        <div id="pokemon-encounters" tabindex="-1">
          <Encounters {lang} varieties={view.record.varieties} {pokemon} version={context.version} references={view.references} game={gameName} />
        </div>
      </div>
    </div>
  {/if}
</article>

<style>
  article {
    --surface-muted: var(--page-background);
    overflow-wrap: anywhere;
  }

  article :global(h2:not(.visually-hidden)) {
    font-family: var(--font-display);
    font-weight: 400;
  }

  article > nav ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    margin-block: 0.75rem;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
    justify-content: space-between;
  }

  article > nav a {
    display: inline-flex;
    align-items: center;
    min-height: 2.5rem;
    padding: 0.375rem 0.625rem;
    border: var(--border-width) solid var(--border-strong);
    text-decoration: none;
  }

  article > nav a:hover { background: var(--accent-soft); }

  .detail-columns { margin-block-start: 2rem; }

  .detail-column {
    display: grid;
    align-content: start;
    gap: 1.5rem;
    min-width: 0;
  }

  .detail-column + .detail-column { margin-block-start: 1.5rem; }

  #pokemon-evolution :global(h2),
  #pokemon-dex :global(h2) { margin-block-start: 0; }

  @media (min-width: 76rem) {
    .detail-columns {
      display: grid;
      grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr);
      gap: 1.5rem;
    }

    .detail-column + .detail-column { margin-block-start: 0; }
    .detail-column--main { --learnset-max-height: clamp(24rem, 56vh, 36rem); }
  }
</style>
