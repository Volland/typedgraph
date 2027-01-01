<!-- The places that can be read, and how many more there are. -->
<script lang="ts">
  import type { Place } from '../types.js';
  import PlaceCard from './PlaceCard.svelte';
  import { plural } from './text.js';

  const { places, count, selected, cards = false, what }: { places: Place[]; count: number; selected: string | null; cards?: boolean; /** What such a place is, for those not shown. */ what: string } = $props();
</script>

{#snippet list()}{#each places as p (`${p.file}:${p.line}`)}<PlaceCard place={p} {selected} />{/each}{/snippet}

{#if places.length}{#if cards}<div class="cards">{@render list()}</div>{:else}{@render list()}{/if}{/if}
{#if count > places.length}<p class="muted">{places.length ? `And ${plural(count - places.length, `${what} that is`, `${what}s that are`)} not shown here` : plural(count, what)}</p>{/if}
