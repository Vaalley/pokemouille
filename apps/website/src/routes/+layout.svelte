<script lang="ts">
  import "../app.css";
  import { onMount } from "svelte";
  import { startWebVitals } from "#lib/metrics.ts";
  import type { LayoutProps } from "./$types";

  let { children }: LayoutProps = $props();
  onMount(startWebVitals);
</script>

{@render children()}
