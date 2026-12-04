<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { isLanguage } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/messages.ts";

  const requestedLang = $derived.by(() => {
    const root = new URL(resolve("/"), page.url.href);
    return page.params.lang ?? page.url.pathname.slice(root.pathname.length).split("/", 1)[0];
  });
  const lang = $derived(isLanguage(requestedLang) ? requestedLang : "en");
  const heading = $derived(t(lang, page.status === 404 ? "error.notFound" : "error.unavailable"));
</script>

<svelte:head><title>{heading} | {t(lang, "site.name")}</title></svelte:head>

<section class="reference-page error-page" lang={lang} aria-labelledby="page-error-title">
  <header class="page-masthead">
    <p class="page-meta">{page.status}</p>
    <h1 id="page-error-title">{heading}</h1>
  </header>
  <a class="page-action" href={resolve(`${lang}/`)}>{t(lang, "home.title")}</a>
</section>

<style>
  .error-page { max-width: 90rem; margin-inline: auto; padding: 2rem clamp(1rem, 3.5vw, 3rem); }
  :global(main) .error-page { padding: 0; }
</style>
