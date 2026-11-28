<script lang="ts">
  import type { PokemonVariety, ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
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
    varieties: readonly PokemonVariety[];
    /** Identifier of the form currently shown. */
    selected: string;
    hrefFor: (identifier: string) => string;
  } = $props();

  const id = $props.id();
  let failedImages = $state<Record<string, boolean>>({});

  function thumbnail(variety: PokemonVariety): string | null {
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
      {@const label = `${form.name.text} (${details})`}
      {@const megaIcon = form.isMega && (!multipleMegas || megaSuffix)}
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
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <defs>
                <linearGradient id={`${id}-${form.id}-mega`} x2="0" y2="1">
                  <stop stop-color="#f47099" />
                  <stop offset=".31" stop-color="#f6c357" />
                  <stop offset=".53" stop-color="#75d586" />
                  <stop offset=".75" stop-color="#5bbfea" />
                  <stop offset="1" stop-color="#ae85ed" />
                </linearGradient>
              </defs>
              <path fill={`url(#${id}-${form.id}-mega)`} stroke="currentColor" stroke-width="1"
                d="M14 1c1 5-7 6-7 10 0 2 2 3 4 3-1-2 1-4 3-5 2-2 3-4 0-8ZM10 23c-1-5 7-6 7-10 0-2-2-3-4-3 1 2-1 4-3 5-2 2-3 4 0 8Z" />
              <circle cx="12" cy="12" r="1.65" fill="currentColor" />
            </svg>
            {#if megaSuffix}<span class="mega-suffix" aria-hidden="true">{megaSuffix}</span>{/if}
          {:else if gigantamax}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path stroke="#e96889" stroke-width="2" d="m4 5 8 7 8-7M4 19l8-7 8 7M7 4l2 4m8-4-2 4M7 20l2-4m8 4-2-4" />
              <path fill="currentColor" d="m12 8 3 4-3 4-3-4Z" />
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
