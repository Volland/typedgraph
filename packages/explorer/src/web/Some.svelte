<!-- A list whose first few items are shown until the reader asks for the rest. -->
<script lang="ts" generics="T extends { id: string }">
  import type { Snippet } from 'svelte';

  const { title, items, item }: { title: string; items: T[]; item: Snippet<[T]> } = $props();
  const FEW = 8;
  let all = $state(false);
</script>

{#if items.length}
  <div class="pad part">
    <h3>{title}</h3>
    <ul class="links">{#each all ? items : items.slice(0, FEW) as x (x.id)}{@render item(x)}{/each}</ul>
    {#if items.length > FEW}<button type="button" class="button" onclick={() => (all = !all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>{/if}
  </div>
{/if}
