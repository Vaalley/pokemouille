<script lang="ts">
  import { Label, Select } from "bits-ui";
  import type { ResolvedPokemon } from "../../../../../../packages/pokemon-data/src/index.ts";
  import type { Language } from "#lib/i18n/core.ts";
  import { t } from "#lib/i18n/pokemon.ts";
  import Localized from "./Localized.svelte";

  let {
    lang,
    forms,
    selected,
    onselect,
  }: {
    lang: Language;
    forms: ResolvedPokemon["forms"];
    /** Identifier of the form currently shown. */
    selected: string;
    onselect: (identifier: string) => void;
  } = $props();

  const id = $props.id();

  const STATUS_KEYS = {
    available: "forms.status.available",
    "not-introduced": "forms.status.notIntroduced",
    unknown: "forms.status.unknown",
  } as const satisfies Record<ResolvedPokemon["status"], string>;

  const options = $derived(
    forms.map((form) => ({
      form,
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
  const items = $derived(
    options.map(({ form, details }) => ({
      value: form.identifier,
      label: `${form.name.text} (${details})`,
    })),
  );
</script>

<div class="form-selector">
  <Label.Root for="{id}-form" class="form-label">{t(lang, "forms.label")}</Label.Root>
  <Select.Root
    type="single"
    allowDeselect={false}
    value={selected}
    onValueChange={(next) => {
      if (next && next !== selected) onselect(next);
    }}
    {items}
  >
    <Select.Trigger id="{id}-form" class="form-trigger">
      {#if current}
        <span class="form-value">
          <strong><Localized text={current.form.name} /></strong>
          <span class="form-detail">({current.details})</span>
        </span>
      {/if}
    </Select.Trigger>
    <Select.Portal>
      <Select.Content class="forms-menu" collisionPadding={12} sideOffset={8} preventScroll>
        <Select.Viewport>
          {#each options as { form, details } (form.id)}
            <Select.Item value={form.identifier} label="{form.name.text} ({details})" class="form-option">
              <strong><Localized text={form.name} /></strong>
              <span class="form-detail">({details})</span>
            </Select.Item>
          {/each}
        </Select.Viewport>
      </Select.Content>
    </Select.Portal>
  </Select.Root>
</div>

<style>
  :global(.forms-menu) { width: min(28rem, calc(100vw - 1.5rem)); max-width: calc(100vw - 1.5rem); max-height: min(24rem, var(--bits-floating-available-height, calc(100dvh - 2rem))); }
  :global(.forms-menu .form-option) { display: block; overflow-wrap: anywhere; }
</style>
