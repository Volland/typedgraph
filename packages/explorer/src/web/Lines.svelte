<script lang="ts">
  import type { SourceLine } from '../types.js';
  import Html from './Html.svelte';

  const { lines, marked, about, label, prose, whole = false, scrollTo }: { lines: SourceLine[]; marked: (line: number) => boolean; /** Lines of the declaration that is shown. */ about?: (line: number) => boolean; label: string; prose: boolean; whole?: boolean; scrollTo: string } = $props();
  let box: HTMLElement;
  const target = $derived(scrollTo);

  // Only when `scrollTo` changes, not when the lines do: the reader may be anywhere in them.
  $effect(() => {
    const first = target && box.querySelector('.marked');
    if (!first) return;
    // A whole file scrolls in its box alone, so that the heading above it stays in view.
    if (whole) box.scrollTop += first.getBoundingClientRect().top - box.getBoundingClientRect().top - 5;
    else first.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex: the keyboard has to scroll it -->
<div class={['lines', { prose, whole }]} bind:this={box} tabindex="0" role="region" aria-label={label}>
  <div>{#each lines as l (l.line)}<div class={['line', { marked: marked(l.line), about: about?.(l.line) }]}><span class="no">{l.line}</span><Html class="text" tag="span" html={l.html || ' '} /></div>{/each}</div>
</div>
