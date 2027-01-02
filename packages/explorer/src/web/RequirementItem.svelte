<!-- A requirement in a list. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { typeIcon } from '../icons.js';
  import Icon from './Icon.svelte';
  import { requirementHref } from './site.js';

  const { q, children }: { q: { id: string; name: string; capability: string; change: string | null }; children?: Snippet } = $props();
</script>

<li class="entry"><Icon of={typeIcon('Requirement')} /><a href={requirementHref(q.id, q.change)}>{q.name}</a><span class="muted">{q.capability}{q.change ? `, pending in ${q.change}` : ''}{@render children?.()}</span></li>
