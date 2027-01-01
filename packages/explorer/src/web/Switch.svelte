<!-- Buttons of which one is chosen. Resting on one says what it does. -->
<script lang="ts" generics="T extends string">
  const { label, options, value, pick }: { label: string; options: { key: T; text: string; about: string }[]; value: T; pick: (v: T) => void } = $props();
  const uid = $props.id();
</script>

<div class="switch" role="group" aria-label={label}>
  {#each options as o (o.key)}
    <button type="button" aria-pressed={o.key === value} aria-describedby={`${uid}-${o.key}`} onclick={() => pick(o.key)}>{o.text}</button><span class="tip" role="tooltip" id={`${uid}-${o.key}`}>{o.about}</span>
  {/each}
</div>
