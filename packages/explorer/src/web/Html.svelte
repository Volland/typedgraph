<!-- Text rendered by the server. Its word links open the word beside the page that is shown. -->
<script lang="ts">
  import { here, withParams } from './router.svelte.js';
  import { ownLinks } from './site.js';

  const { html, tag = 'div', class: cls }: { html: string; tag?: 'div' | 'span'; class?: string } = $props();
  const word = $derived(here().params.get('word'));
  const base = $derived(withParams({ src: null, word: '' }).replace(/&/g, '&amp;'));
  const linked = $derived(ownLinks(html).replace(/href="#word:([^"]*)"/g, (_, name: string) => `href="${base}${name}"${word !== null && decodeURIComponent(name) === word ? ' aria-current="true"' : ''}`));
</script>

<svelte:element this={tag} class={cls}>{@html linked}</svelte:element>
