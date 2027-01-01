<!-- A drawing for what something is. Without `quiet` it also says so, on hover and to screen readers. -->
<script lang="ts">
  import type { Meaning } from '../icons.js';

  const { of, quiet = false }: { of: Meaning; /** The word already stands beside it. */ quiet?: boolean } = $props();
</script>

<svg class="icon" role={quiet ? undefined : 'img'} aria-label={quiet ? undefined : of.label} aria-hidden={quiet ? 'true' : undefined}>{#if !quiet}<title>{of.label}</title>{/if}<use href={`#i-${of.icon}`} /></svg>
