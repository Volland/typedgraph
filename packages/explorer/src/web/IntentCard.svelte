<!-- A docs section that explains the requirement, with how it was found. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { sectionIcon } from '../icons.js';
  import type { SectionLink } from '../types.js';
  import Icon from './Icon.svelte';
  import { withParams } from './router.svelte.js';
  import { docHref } from './site.js';

  const { s, selected, children }: { s: SectionLink; selected: string | null; children: Snippet } = $props();
  const at = $derived(`${s.file}:${s.line}`);
</script>

<div class="intent">
  <a class="card" href={withParams({ src: at, word: null })} aria-current={selected === at ? 'true' : undefined}>
    <span><Icon of={sectionIcon(s.types)} quiet /><strong>{s.title}</strong> <span class="muted">{[...s.types, ...(s.path.length ? [`in ${s.path.join(' / ')}`] : [])].join(' ')}</span></span>
    <span>{s.summary}</span>
    <span class="muted">{@render children()}</span>
  </a>
  <a class="more" href={docHref(s.id)}>Read the section</a>
</div>
