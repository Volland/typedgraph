<!-- A docs section in a list. With a quote, resting on the row shows the text that links here. -->
<script lang="ts">
  import { sectionIcon } from '../icons.js';
  import type { QuotePart, SectionLink } from '../types.js';
  import FilePath from './FilePath.svelte';
  import Icon from './Icon.svelte';
  import { quoted } from './preview.js';
  import { docHref } from './site.js';

  const { s, how = [], quote = [], eye = false }: { s: SectionLink; how?: string[]; quote?: QuotePart[]; /** In the right pane, which can show the whole file. */ eye?: boolean } = $props();
</script>

<li class="entry" {@attach (li) => quoted(li, quote.length ? quote : undefined)}>
  <Icon of={sectionIcon(s.types)} /><a href={docHref(s.id)}>{s.title}</a><FilePath file={s.file} line={s.line} text={s.file} {eye} />{#each how as h}<span class="how">{h}</span>{/each}
</li>
