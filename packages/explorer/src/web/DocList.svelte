<script lang="ts">
  import { onMount } from 'svelte';
  import type { Index } from '../types.js';
  import { docHref } from './site.js';

  const { index, id }: { index: Index; id: string } = $props();
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const file = $derived(id.split('#')[0]!);
  const isOpen = (f: string): boolean => same(f, file) || same(f.replace(/\.md$/, ''), file);
  let nav: HTMLElement;

  // Only when the list comes: opening another section leaves it where the reader has it.
  onMount(() => {
    nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
</script>

<div bind:this={nav}>
  <p class="top muted">{index.docsDir}</p>
  <ul class="tree docs">
    {#each index.docs as d (d.file)}
      <li>
        <a href={docHref(d.id)} aria-current={same(id, d.id) ? 'page' : undefined} class={{ on: isOpen(d.file) }}><span>{d.file.slice(index.docsDir.length + 1).replace(/\.md$/, '')}</span></a>
        {#if isOpen(d.file)}<ul>{#each d.sections as s (s.id)}<li><a class={`d${Math.min(s.depth, 5)}`} href={docHref(s.id)} aria-current={same(id, s.id) ? 'page' : undefined}><span>{s.title}</span></a></li>{/each}</ul>{/if}
      </li>
    {/each}
  </ul>
</div>
