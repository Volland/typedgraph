<!-- Rendered or Markdown, kept in the address. -->
<script lang="ts">
  import { here, navigate, withParams } from './router.svelte.js';

  const markdown = $derived(here().params.get('view') === 'markdown');
  const show = (view: string | null): void => navigate(withParams({ view }));
</script>

<div class="switch icons" role="group" aria-label="View as">
  <button type="button" aria-pressed={!markdown} aria-label="Rendered" title="Rendered" onclick={() => show(null)}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></svg>
  </button>
  <button type="button" aria-pressed={markdown} aria-label="Markdown" title="Markdown" onclick={() => show('markdown')}>
    <svg aria-hidden="true" width="22" height="18" viewBox="0 0 28 22"><rect x="1" y="2" width="26" height="18" rx="3" /><path d="M6 15V7l3.5 4L13 7v8M20 7v8M17 12l3 3 3-3" /></svg>
  </button>
</div>
