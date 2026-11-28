<script lang="ts">
  import { Select } from "bits-ui";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { PathnameWithSearchOrHash } from "$app/types";
  import { swapLanguageHref, writePreference } from "../data/context.ts";
  import { LANGUAGES } from "../i18n/core.ts";
  import type { Language } from "../i18n/core.ts";
  import { LANGUAGE_ENDONYMS, t } from "../i18n/messages.ts";

  let { lang }: { lang: Language } = $props();

  const items = LANGUAGES.map((language) => ({
    value: language,
    label: LANGUAGE_ENDONYMS[language],
  }));

  // Prerendering cannot read the query string, and hydration keeps server-rendered hrefs,
  // so targets carry `?version=`/`?form=` only once the component runs in the browser.
  let hydrated = $state(false);
  onMount(() => {
    hydrated = true;
  });

  const source = $derived(
    hydrated ? (page.shallow?.url ?? page.url) : { pathname: page.url.pathname, search: "", hash: "" },
  );

  function href(language: Language) {
    return resolve(swapLanguageHref(source, language).slice(1) as PathnameWithSearchOrHash);
  }

  function select(next: string) {
    const language = LANGUAGES.find((entry) => entry === next);
    if (!language || language === lang) return;
    writePreference("language", language);
    void goto(href(language));
  }
</script>

<div class="language-selector">
  <!-- Disabled until hydrated, like the game selector: without JavaScript it can't navigate. -->
  <Select.Root type="single" allowDeselect={false} value={lang} onValueChange={select} disabled={!hydrated} {items}>
    <Select.Trigger aria-label={`${t(lang, "language.label")}: ${LANGUAGE_ENDONYMS[lang]}`}>
      <span>{lang.toUpperCase()}</span>
      <span aria-hidden="true">▾</span>
    </Select.Trigger>
    <Select.Portal>
      <Select.Content class="language-options" align="end" collisionPadding={8} sideOffset={4}>
        <Select.Viewport>
          {#each LANGUAGES as language (language)}
            <Select.Item value={language} label={LANGUAGE_ENDONYMS[language]} lang={language}>
              {LANGUAGE_ENDONYMS[language]}
            </Select.Item>
          {/each}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
  <!-- The select needs JavaScript; plain links keep every translation reachable without it. -->
  <noscript>
    <ul class="inline-list">
      {#each LANGUAGES as language (language)}
        <li>
          <a
            href={href(language)}
            hreflang={language}
            lang={language}
            aria-current={language === lang ? "true" : undefined}>{LANGUAGE_ENDONYMS[language]}</a
          >
        </li>
      {/each}
    </ul>
  </noscript>
</div>

<style>
  .language-selector :global([data-select-trigger]) {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2rem;
    padding: 0.125rem 0.5rem;
    border-width: 2px;
    border-radius: 0;
    font: 0.875rem / 1.25 var(--font-display);
  }

  :global(.language-options) {
    --data-rule: 2px;
    border-width: 2px;
    border-radius: 0;
  }

  :global(.language-options [data-select-item][data-selected]::after) {
    content: none;
  }
  .inline-list { margin: 0; padding: 0; list-style: none; }
  .inline-list a { display: inline-flex; align-items: center; min-height: 2.75rem; padding-inline: 0.5rem; }
  .inline-list a[aria-current] { border-inline-start: var(--data-rule) solid var(--accent); font-weight: 600; }
</style>
