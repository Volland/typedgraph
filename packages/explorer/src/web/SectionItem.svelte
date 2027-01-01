<script lang="ts">
  import type { SectionLink } from '../types.js';
  import { docHref } from './site.js';

  const { s }: { s: SectionLink } = $props();
</script>

<li><a href={docHref(s.id)}>{s.title}</a><span class="muted">{s.file}</span></li>
