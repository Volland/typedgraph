<!-- A Markdown file as written, at the part that is shown. -->
<script lang="ts">
  import type { MarkdownFile } from '../types.js';
  import { answerOf } from './api.svelte.js';
  import Lines from './Lines.svelte';

  const { file, line }: { file: string; line: number } = $props();
  const r = answerOf<MarkdownFile>(() => `/api/markdown?at=${encodeURIComponent(`${file}:${line}`)}`);
</script>

{#if r.current && 'problem' in r.current}
  <p>{r.current.problem.error}</p>
{:else if r.current}
  {const { lines, from, to } = $derived(r.current.data)}
  <Lines {lines} marked={(l) => l >= from && l <= to} label={`${file} as Markdown`} prose whole scrollTo={`${file}:${line}`} />
{/if}
