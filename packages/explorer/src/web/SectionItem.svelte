<script lang="ts">
  import type { SectionLink } from '../types.js';
  import { docHref } from './site.js';

  const { s, how = [] }: { s: SectionLink; how?: string[] } = $props();
</script>

<li><a href={docHref(s.id)}>{s.title}</a><span class="muted">{s.file}</span>{#each how as h}<span class="how">{h}</span>{/each}</li>
