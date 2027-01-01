<!-- A docs section in a list. With a quote, resting on the row shows the text that links here. -->
<script lang="ts">
  import { sectionIcon } from '../icons.js';
  import type { QuotePart, SectionLink } from '../types.js';
  import Icon from './Icon.svelte';
  import { quoted } from './preview.js';
  import { docHref } from './site.js';

  const { s, how = [], quote = [] }: { s: SectionLink; how?: string[]; quote?: QuotePart[] } = $props();
</script>

<li class="entry" {@attach (li) => quoted(li, quote.length ? quote : undefined)}>
  <Icon of={sectionIcon(s.types)} /><a href={docHref(s.id)}>{s.title}</a><code class="muted">{s.file}</code>{#each how as h}<span class="how">{h}</span>{/each}
</li>
