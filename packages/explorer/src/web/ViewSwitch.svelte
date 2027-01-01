<!-- Page or Markdown, kept in the address. -->
<script lang="ts">
  import { here, navigate, withParams } from './router.svelte.js';
  import Switch from './Switch.svelte';

  const view = $derived(here().params.get('view') === 'markdown' ? 'markdown' : 'page');
</script>

<Switch label="View as" options={[['page', 'Page'], ['markdown', 'Markdown']]} value={view} pick={(v) => navigate(withParams({ view: v === 'page' ? null : v }))} />
