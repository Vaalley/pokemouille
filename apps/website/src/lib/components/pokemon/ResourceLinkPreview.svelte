<script lang="ts">
  import { LinkPreview } from "bits-ui";
  import type { Snippet } from "svelte";

  let { href, class: linkClass, children, heading, description }: {
    href: string;
    class?: string;
    children: Snippet;
    heading: Snippet;
    description: Snippet;
  } = $props();
</script>

<LinkPreview.Root openDelay={150} closeDelay={250}>
  <LinkPreview.Trigger>
    {#snippet child({ props })}
      {const { role: _role, ...linkProps } = $derived(props)}
      <a {...linkProps} {href} class={linkClass}>{@render children()}</a>
    {/snippet}
  </LinkPreview.Trigger>
  <LinkPreview.Portal>
    <LinkPreview.Content class="resource-link-preview" side="bottom" align="start" sideOffset={8} collisionPadding={12}>
      <div class="heading">{@render heading()}</div>
      <p class="description">{@render description()}</p>
    </LinkPreview.Content>
  </LinkPreview.Portal>
</LinkPreview.Root>

<style>
  :global(.resource-link-preview) {
    z-index: 60;
    width: min(22rem, calc(100vw - 1.5rem));
    max-height: var(--bits-floating-available-height, calc(100dvh - 1.5rem));
    overflow-y: auto;
    border: var(--border-width) solid var(--border-strong);
    background: var(--surface);
    color: var(--page-text);
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border-block-end: var(--border-width) solid var(--border);
    background: var(--surface-muted);
    font: 1rem / 1.25 var(--font-display);
    overflow-wrap: anywhere;
  }
  .description {
    margin: 0;
    padding: 0.625rem 0.75rem;
    font-size: 0.875rem;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
</style>
