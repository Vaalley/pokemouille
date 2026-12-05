<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { pickRootLanguage, readPreference } from "#lib/data/context.ts";
  import { DEFAULT_LANGUAGE } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/messages.ts";

  const englishHref = resolve(`${DEFAULT_LANGUAGE}/`);

  // Only `/` picks a language for the visitor; explicit localized URLs are never redirected.
  onMount(() => {
    const lang = pickRootLanguage(readPreference("language"));
    void goto(resolve(`${lang}/`), { replace: true });
  });
</script>

<svelte:head>
  <title>{t(DEFAULT_LANGUAGE, "site.name")}</title>
  <noscript><meta http-equiv="refresh" content={`0;url=${englishHref}`} /></noscript>
</svelte:head>

<main id="main" class="reference-page">
  <a class="page-action" href={englishHref}>Continue in English</a>
</main>
