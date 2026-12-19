<script lang="ts">
  import type { PokemonVarietyCore, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/pokemon.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    forms,
    varieties,
    selected,
    hrefFor,
  }: {
    lang: Language;
    forms: ResolvedPokemon["forms"];
    varieties: readonly PokemonVarietyCore[];
    /** Identifier of the form currently shown. */
    selected: string;
    hrefFor: (identifier: string) => string;
  } = $props();

  const id = $props.id();
  let failedImages = $state<Record<string, boolean>>({});

  function thumbnail(variety: PokemonVarietyCore): string | null {
    const { sprites, artwork } = variety.media;
    if (sprites && typeof sprites === "object" && "front_default" in sprites &&
        typeof sprites.front_default === "string" && sprites.front_default) return sprites.front_default;
    return artwork;
  }

  // Cosmetic forms can share the same stored artwork. Only use that image on
  // the variety's default form so distinct choices don't get the same icon.
  const thumbnails = $derived(new Map(
    varieties.flatMap((variety) => {
      const form = variety.forms.find((form) => form.isDefault);
      const url = thumbnail(variety);
      return form && url ? [[form.id, url] as const] : [];
    }),
  ));

  const multipleMegas = $derived(forms.filter((form) => form.isMega).length > 1);

  const STATUS_KEYS = {
    available: "forms.status.available",
    "not-introduced": "forms.status.notIntroduced",
    unknown: "forms.status.unknown",
  } as const satisfies Record<ResolvedPokemon["status"], string>;

  const options = $derived(
    forms.map((form) => ({
      form,
      image: thumbnails.get(form.id),
      megaSuffix: multipleMegas && form.isMega ? /-mega-([xyz])$/.exec(form.identifier)?.[1]?.toUpperCase() : undefined,
      gigantamax: form.identifier.endsWith("-gmax") || form.identifier.endsWith("-gigantamax"),
      details: [
        t(lang, STATUS_KEYS[form.status]),
        form.isBattleOnly ? t(lang, "forms.battleOnly") : null,
        form.isMega ? t(lang, "forms.mega") : null,
      ]
        .filter((detail) => detail !== null)
        .join(", "),
    })),
  );
  const current = $derived(options.find(({ form }) => form.identifier === selected));
</script>

<nav class="form-selector" aria-labelledby={id}>
  <p class="form-heading">
    <span id={id} class="form-label">{t(lang, "forms.label")}</span>
    {#if current}
      <span aria-hidden="true">·</span>
      <Localized text={current.form.name} />
    {/if}
  </p>
  <ul class="form-shortcuts">
    {#each options as { form, details, image, megaSuffix, gigantamax } (form.id)}
      {const label = $derived(`${form.name.text} (${details})`)}
      {const megaIcon = $derived(form.isMega && (!multipleMegas || megaSuffix))}
      <li>
        <a
          href={hrefFor(form.identifier)}
          data-sveltekit-noscroll
          aria-current={form.identifier === selected ? "page" : undefined}
          aria-label={label}
          title={label}
          data-status={form.status}
        >
          {#if megaIcon}
            <svg width="24" height="24" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
              <defs>
                <linearGradient id={`${id}-${form.id}-mega`} x2="0" y2="1">
                  <stop stop-color="#f47099" />
                  <stop offset=".31" stop-color="#f6c357" />
                  <stop offset=".53" stop-color="#75d586" />
                  <stop offset=".75" stop-color="#5bbfea" />
                  <stop offset="1" stop-color="#ae85ed" />
                </linearGradient>
              </defs>
              <path fill={`url(#${id}-${form.id}-mega)`}
                d="M7 0h2v3H8v1H7v1H5v2H3V4h1V3h1V2h2zm0 5h2v3H8v1H7v1H5v2H3V9h1V8h1V7h2z" />
              <path fill="currentColor" d="M5 5h2v2H5z" />
            </svg>
            {#if megaSuffix}<span class="mega-suffix" aria-hidden="true">{megaSuffix}</span>{/if}
          {:else if gigantamax}
            <svg width="24" height="24" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
              <path fill="#e96889" d="M1 2h2v1h2v1h2V3h2V2h2v2H9v1H7v2h2v1h2v2H9V9H7V8H5v1H3v1H1V8h2V7h2V5H3V4H1z" />
              <path fill="currentColor" d="M5 5h2v2H5z" />
            </svg>
          {:else if image && !failedImages[image]}
            <img src={image} alt="" width="36" height="36" onerror={() => { failedImages[image] = true; }} />
          {:else}
            <span class="form-name"><Localized text={form.name} /></span>
          {/if}
        </a>
      </li>
    {/each}
  </ul>
</nav>
<style>
  .form-selector { margin-block: 0.75rem; }
  .form-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.375rem;
    margin: 0 0 0.375rem;
    color: var(--muted);
    font-size: var(--data-label-size);
  }
  .form-label, .mega-suffix { font-family: var(--font-display); }
  .form-shortcuts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .form-shortcuts li { min-width: 0; max-width: 100%; }
  .form-shortcuts a:any-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2.75rem;
    min-height: 2.75rem;
    max-width: 100%;
    padding: 0.125rem;
    border: var(--border-width) solid var(--border-strong);
    border-radius: 0;
    color: var(--page-text);
    text-decoration: none;
    vertical-align: top;
  }
  .form-shortcuts a[data-status="not-introduced"] { border-style: dashed; }
  .form-shortcuts a[data-status="unknown"] { border-style: dotted; }
  .form-shortcuts a:is(:hover, :focus-visible, [aria-current]) { background: var(--surface-muted); }
  .form-shortcuts a[aria-current] { border-color: var(--page-text); box-shadow: inset 0 -2px var(--page-text); }
  .form-shortcuts svg { flex: none; }
  .form-shortcuts img { object-fit: contain; image-rendering: pixelated; }
  .mega-suffix { font-size: 0.75rem; }
  .form-name { padding-inline: 0.375rem; font-size: var(--data-label-size); overflow-wrap: anywhere; }
</style>
