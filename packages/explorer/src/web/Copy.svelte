<script lang="ts">
  import { copyText, SHOWN_MS } from './copy.js';
  import Icon from './Icon.svelte';

  const { text, label, corner = false }: { text: string; label: string; /** In the corner of a code block instead of after the text. */ corner?: boolean } = $props();
  let done = $state(false);

  $effect(() => {
    if (!done) return;
    const t = setTimeout(() => (done = false), SHOWN_MS);
    return () => clearTimeout(t);
  });

  async function copy(): Promise<void> {
    await copyText(text);
    done = true;
  }
</script>

<button type="button" class={corner ? 'copy' : 'copy-after'} aria-label={done ? 'Copied' : label} onclick={copy}><Icon of={{ icon: done ? 'check' : 'copy', label: '' }} quiet /><span class="unseen" aria-live="polite">{done ? 'Copied' : label}</span></button>
