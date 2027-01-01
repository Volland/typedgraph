<script lang="ts">
  import type { Problem } from '../types.js';

  const { problem, href }: { problem: Problem; href: (id: string) => string } = $props();
</script>

<div class="empty">
  <h1>Not found</h1>
  <p>{problem.error}</p>
  {#if problem.suggestion}<p>The closest match is <a href={href(problem.suggestion.id)}>{problem.suggestion.title}</a>.</p>{/if}
</div>
