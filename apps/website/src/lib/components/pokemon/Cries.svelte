<script lang="ts">
  import { onDestroy } from "svelte";
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/cries.ts";

  let { lang, cries }: { lang: Language; cries: ResolvedPokemon["cries"] } = $props();

  const sources = $derived([
    ...(cries.latest ? [{ id: "latest" as const, url: cries.latest }] : []),
    ...(cries.legacy && cries.legacy !== cries.latest
      ? [{ id: "legacy" as const, url: cries.legacy }]
      : []),
  ]);
  let selected = $state("latest");
  const source = $derived(sources.find((entry) => entry.id === selected) ?? sources[0]);
  let context: AudioContext | undefined;
  let buffer: AudioBuffer | undefined;
  let voice: AudioBufferSourceNode | undefined;
  let request: AbortController | undefined;
  let preparation: Promise<void> | undefined;
  let starting = $state(false);
  let startedAt = 0;
  let frame = 0;
  let loading = $state(false);
  let playing = $state(false);
  let failed = $state(false);
  let elapsed = $state(0);
  let duration = $state(0);
  let waveform = $state("");
  const clipId = $props.id();
  const barCount = 64;
  const dotPitch = 3;
  const dotSize = 2;
  const halfRows = 4;
  const matrixWidth = barCount * dotPitch;
  const matrixHeight = 2 * halfRows * dotPitch + dotSize;

  function stop() {
    cancelAnimationFrame(frame);
    if (voice) {
      voice.onended = null;
      voice.stop();
      voice.disconnect();
      voice = undefined;
    }
    playing = false;
  }

  $effect(() => {
    const url = source?.url;
    elapsed = duration = 0;
    waveform = "";
    loading = failed = starting = false;
    if (url) void prepare(url);
    return () => {
      request?.abort();
      request = undefined;
      preparation = undefined;
      stop();
      buffer = undefined;
    };
  });

  onDestroy(() => {
    void context?.close();
  });

  function waveformPath(audio: AudioBuffer) {
    const levels = new Float64Array(barCount);
    const samplesPerBar = audio.length / barCount;
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
      const samples = audio.getChannelData(channel);
      for (let bar = 0; bar < barCount; bar++) {
        const start = Math.floor(bar * samplesPerBar);
        const end = Math.floor((bar + 1) * samplesPerBar);
        let energy = 0;
        for (let i = start; i < end; i++) {
          const sample = samples[i]!;
          energy += sample * sample;
        }
        levels[bar] = levels[bar]! + energy;
      }
    }
    // RMS per time bin keeps brief spikes from setting the height of a whole bar.
    let max = 0;
    for (let bar = 0; bar < barCount; bar++) {
      const count = Math.floor((bar + 1) * samplesPerBar) - Math.floor(bar * samplesPerBar);
      const level = count ? Math.sqrt(levels[bar]! / (count * audio.numberOfChannels)) : 0;
      levels[bar] = level;
      max = Math.max(max, level);
    }
    return Array.from(levels, (level, index) => {
      const rows = max > 0 ? Math.round(halfRows * level / max) : 0;
      return `M${index * dotPitch + dotSize / 2} ${(halfRows - rows) * dotPitch}v${2 * rows * dotPitch + dotSize}`;
    }).join("");
  }

  function tick() {
    if (!voice || !context) return;
    elapsed = Math.min(duration, context.currentTime - startedAt);
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (!context || !buffer) return;
    stop();
    if (elapsed >= duration) elapsed = 0;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    node.start(0, elapsed);
    startedAt = context.currentTime - elapsed;
    voice = node;
    playing = true;
    node.onended = () => {
      node.disconnect();
      voice = undefined;
      stop();
      elapsed = duration;
    };
    tick();
  }

  function prepare(url: string) {
    if (preparation) return preparation;
    const controller = request ??= new AbortController();
    loading = true;
    failed = false;
    preparation = (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`Cry request failed: ${response.status}`);
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        const decoder = new OfflineAudioContext(1, 1, 44100);
        const decoded = await decoder.decodeAudioData(bytes);
        if (controller.signal.aborted) return;
        buffer = decoded;
        duration = decoded.duration;
        waveform = waveformPath(decoded);
      } catch {
        if (!controller.signal.aborted) failed = true;
      } finally {
        if (request === controller) {
          preparation = undefined;
          loading = false;
        }
      }
    })();
    return preparation;
  }

  async function play() {
    if (!source || starting) return;
    if (playing && context) {
      elapsed = Math.min(duration, context.currentTime - startedAt);
      stop();
      return;
    }
    starting = true;
    failed = false;
    const prepared = buffer ? undefined : prepare(source.url);
    const signal = request?.signal;
    try {
      context ??= new AudioContext();
      // Resume directly from the user gesture, even if decoding is still in progress.
      await Promise.all([context.resume(), prepared]);
      if (!signal?.aborted) start();
    } catch {
      if (!signal?.aborted) failed = true;
    } finally {
      if (!signal?.aborted) starting = false;
    }
  }

  function seek(event: Event & { currentTarget: HTMLInputElement }) {
    const resume = playing;
    elapsed = event.currentTarget.valueAsNumber;
    if (resume && elapsed === duration) stop();
    else if (resume) start();
  }
</script>

<section class="cries" aria-label={t(lang, "heading")}>
  <h2 class="visually-hidden">{t(lang, "heading")}</h2>
  {#if source}
    {@const action = playing ? "pause" : failed ? "retry" : "play"}
    <div class="cry-controls">
      <div class="cry-buttons">
        {#if sources.length > 1}
          <button type="button" class="source"
            onclick={() => { selected = source.id === "latest" ? "legacy" : "latest"; }}>
            {t(lang, source.id)}
          </button>
        {:else}
          <p class="source">{t(lang, source.id)}</p>
        {/if}
        <button type="button" class="play-toggle" onclick={play} aria-disabled={starting}
          aria-label={t(lang, action)} title={t(lang, action)}>
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d={playing ? "M4 2h2v10H4zm4 0h2v10H8z" : "M4 2v10l8-5z"} fill="currentColor" />
          </svg>
        </button>
      </div>
      <div class="waveform">
        {#if waveform}
          <svg viewBox={`0 0 ${matrixWidth} ${matrixHeight}`} preserveAspectRatio="none" aria-hidden="true">
            <defs><clipPath id={clipId}><rect width={matrixWidth * elapsed / duration} height={matrixHeight} /></clipPath></defs>
            <g fill="none" stroke-width={dotSize} stroke-dasharray={`${dotSize} ${dotPitch - dotSize}`}>
              <path d={waveform} stroke="var(--muted)" opacity="0.55" />
              <path d={waveform} stroke="currentColor" clip-path={`url(#${clipId})`} />
            </g>
          </svg>
          <input type="range" min="0" max={duration} step="any" value={elapsed} oninput={seek}
            aria-label={t(lang, "seek")}
            aria-valuetext={t(lang, "position", { elapsed: elapsed.toFixed(2), duration: duration.toFixed(2) })} />
        {:else if loading}
          <span class="source" role="status">{t(lang, "loading")}</span>
        {/if}
      </div>
    </div>
    {#if failed}
      <p class="note" role="alert">{t(lang, "error")}</p>
      <div class="actions">
        <a href={source.url} target="_blank" rel="noopener noreferrer">{t(lang, "open")}</a>
      </div>
    {/if}
  {:else}
    <p class="note">{t(lang, "missing")}</p>
  {/if}
</section>

<style>
  .cry-controls { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 0.5rem; }
  .cry-buttons { display: flex; align-items: stretch; border: var(--border-width) solid var(--border-strong); }
  .cry-buttons button {
    display: grid;
    place-items: center;
    min-height: 2.75rem;
    border: 0;
    background: transparent;
  }
  .cry-buttons button:hover { background: var(--accent-soft); }
  .cry-buttons button:focus-visible { outline-offset: -2px; }
  .source {
    display: grid;
    place-items: center;
    min-width: 5rem;
    padding-inline: 0.625rem;
    margin: 0;
    font-size: var(--data-label-size);
  }
  .cry-buttons .play-toggle {
    width: 2.75rem;
    padding: 0;
    border-inline-start: var(--border-width) solid var(--border-strong);
  }
  .waveform { position: relative; display: grid; align-items: center; height: 2.75rem; }
  .waveform svg { display: block; width: 100%; height: 26px; shape-rendering: crispEdges; }
  .waveform input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .waveform:focus-within { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
</style>
