<!-- What can be typed before the words of a search. A modal dialog: the browser keeps the keyboard in it and closes it with Esc. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Search help]]
  import { onMount } from 'svelte';
  import { HELP_TITLE, NOTES, OPERATORS } from '../help.js';
  import Icon from './Icon.svelte';

  const { section, pick, closed }: { /** The section to start at, by its place. */ section: number | null; pick: (operator: string) => void; closed: () => void } = $props();
  let dialog: HTMLDialogElement;
  const uid = $props.id();

  onMount(() => {
    dialog.showModal();
    dialog.querySelectorAll<HTMLElement>(section === null ? 'h2' : 'h3')[section ?? 0]?.focus();
  });
  function use(operator: string): void {
    pick(operator);
    dialog.close();
  }
</script>

<!-- The dialog has no space of its own, so a click on the element itself is one beside it. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} class="help" aria-labelledby={uid} onclose={closed} onclick={(e) => { if (e.target === dialog) dialog.close(); }}>
  <div class="top"><h2 id={uid} tabindex="-1">Help: {HELP_TITLE}</h2><button type="button" class="close" aria-label="Close" onclick={() => dialog.close()}><Icon of={{ icon: 'x', label: '' }} quiet /></button></div>
  <div class="body">
    <p>Start with one of these search operators to find only one kind of result, for example <code>function: trace</code>. Click an operator to use it.</p>
    {#each OPERATORS as g (g.title)}
      <div class="cols"><h3 tabindex="-1">{g.title}</h3><span>What it matches</span></div>
      {#each g.operators as o (o.operator)}
        <button type="button" class="op" onclick={() => use(o.operator)}><code>{o.operator}</code><span>{o.finds}</span></button>
      {/each}
    {/each}
    <h3 tabindex="-1">{NOTES.title}</h3>
    {#each NOTES.lines as line (line)}<p>{#each line.split('`') as part, i (i)}{#if i % 2}<code>{part}</code>{:else}{part}{/if}{/each}</p>{/each}
  </div>
  <p class="leave">Hint: press <kbd>Esc</kbd> to close this dialog</p>
</dialog>
