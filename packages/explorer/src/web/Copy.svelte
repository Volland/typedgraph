<script lang="ts">
  import Icon from './Icon.svelte';

  const { text, label, icon = false }: { text: string; label: string; /** A small button in the corner of a code block. */ icon?: boolean } = $props();
  let done = $state(false);

  $effect(() => {
    if (!done) return;
    const t = setTimeout(() => (done = false), 2000);
    return () => clearTimeout(t);
  });

  async function copy(): Promise<void> {
    // Browsers offer the clipboard only on localhost and https; over the network the old way still works.
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else {
      const area = document.body.appendChild(document.createElement('textarea'));
      area.value = text;
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    done = true;
  }
</script>

{#if icon}
  <button type="button" class="copy" title={done ? 'Copied' : label} onclick={copy}><Icon of={{ icon: done ? 'check' : 'copy', label: '' }} quiet /><span class="unseen" aria-live="polite">{done ? 'Copied' : label}</span></button>
{:else}
  <button type="button" class="button" onclick={copy}><span aria-live="polite">{done ? 'Copied' : label}</span></button>
{/if}
