<!-- A docs section in a list. With a quote, resting on the row shows the text that links here. -->
<script lang="ts">
  import { sectionIcon } from '../icons.js';
  import type { QuotePart, SectionLink } from '../types.js';
  import Icon from './Icon.svelte';
  import { docHref } from './site.js';

  const { s, how = [], quote = [] }: { s: SectionLink; how?: string[]; quote?: QuotePart[] } = $props();
  const id = $props.id();
</script>

<li class="entry">
  <Icon of={sectionIcon(s.types)} /><a href={docHref(s.id)} aria-describedby={quote.length ? id : undefined}>{s.title}</a><span class="muted">{s.file}</span>{#each how as h}<span class="how">{h}</span>{/each}
  {#if quote.length}<span class="pop" role="tooltip" {id}>{#each quote as q}{#if q.as === 'link'}<mark>{q.text}</mark>{:else if q.as === 'code'}<code>{q.text}</code>{:else}{q.text}{/if}{/each}</span>{/if}
</li>
