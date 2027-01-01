<script lang="ts" generics="T extends string">
  const { label, options, value, pick }: { label: string; options: [T, string][]; value: T; pick: (v: T) => void } = $props();
</script>

<div class="switch" role="group" aria-label={label}>
  {#each options as [v, text] (v)}<button type="button" aria-pressed={v === value} onclick={() => pick(v)}>{text}</button>{/each}
</div>
