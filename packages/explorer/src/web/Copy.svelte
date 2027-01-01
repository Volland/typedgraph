<script lang="ts">
  const { text, label }: { text: string; label: string } = $props();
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

<button type="button" class="button" onclick={copy}><span aria-live="polite">{done ? 'Copied' : label}</span></button>
