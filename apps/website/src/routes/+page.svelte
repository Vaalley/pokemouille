<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { pickRootLanguage, readPreference, writePreference } from "#lib/data/context.ts";
  import { LANGUAGES } from "#lib/i18n/core.ts";
  import { LANGUAGE_ENDONYMS, t } from "#lib/i18n/messages.ts";

  // Only `/` picks a language for the visitor; explicit localized URLs are never redirected.
  onMount(() => {
    const lang = pickRootLanguage(readPreference("language"), navigator.languages);
    void goto(resolve(`${lang}/`), { replace: true });
  });
</script>

<svelte:head>
  <title>{t("en", "root.title")}</title>
</svelte:head>

<main id="main" class="reference-page">
  <header class="page-masthead"><h1>{t("en", "site.name")}</h1></header>
  <nav class="page-panel" aria-labelledby="choose-language">
    <p id="choose-language">
      {#each LANGUAGES as language, index (language)}
        {#if index > 0}
          <span aria-hidden="true"> · </span>
        {/if}
        <span lang={language}>{t(language, "root.choose")}</span>
      {/each}
    </p>
    <ul>
      {#each LANGUAGES as language (language)}
        <li>
          <a
            class="page-action"
            href={resolve(`${language}/`)}
            hreflang={language}
            lang={language}
            onclick={() => writePreference("language", language)}
          >
            {LANGUAGE_ENDONYMS[language]}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
</main>

<style>
  main { padding-block: clamp(2.5rem, 10vh, 7rem); max-width: 42rem; }
  nav { padding: clamp(0.75rem, 3vw, 1.25rem); }
  nav p { margin: 0 0 0.875rem; color: var(--muted); line-height: 1.65; }
  ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
  a.page-action { display: flex; justify-content: space-between; min-height: 2.75rem; }
  a::after { content: "→" / ""; color: var(--muted); }
</style>
