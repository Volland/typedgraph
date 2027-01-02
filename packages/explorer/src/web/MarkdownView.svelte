<!-- A Markdown file as written, at the part that is shown; without a line, the whole of it. -->
<script lang="ts">
  import type { MarkdownFile } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import Lines from './Lines.svelte';

  const { file, line }: { file: string; line: number | null } = $props();
  const r = answerOf<MarkdownFile>(() => `/api/markdown?at=${encodeURIComponent(`${file}:${line ?? 1}`)}`);
</script>

{#if r.current && 'problem' in r.current}
  <p>{r.current.problem.error}</p>
{:else if r.current}
  {const { lines, from, to } = $derived(r.current.data)}
  <Lines {lines} marked={(l) => line !== null && l >= from && l <= to} label={`${file} as Markdown`} prose whole scrollTo={`${file}:${line ?? 1}`} />
{/if}
