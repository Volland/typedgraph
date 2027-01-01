<!-- The requirements by capability, or by change for the pending ones. -->
<script lang="ts" module>
  export type Filter = 'all' | 'gaps' | 'pending';
</script>

<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Requirement list]]
  import { untrack } from 'svelte';
  import type { Index, RequirementItem } from '../types.js';
  import Mark from './Mark.svelte';
  import { here } from './router.svelte.js';
  import { requirementHref } from './site.js';
  import Switch from './Switch.svelte';
  import { complete, linkedAreas } from './text.js';

  let { index, filter = $bindable() }: { index: Index; filter: Filter } = $props();
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const id = $derived(here().params.get('id') ?? '');
  const own = $derived(id.split('#').slice(0, 2).join('#'));
  const change = $derived(here().params.get('change') ?? index.capabilities.flatMap((c) => c.items).find((i) => same(i.id, own))?.change ?? null);
  const current = $derived((/^openspec:([^#]+)#/i.exec(id)?.[1] ?? '').toLowerCase());
  const gapsKnown = $derived(linkedAreas(index.show) !== '');
  const filters = $derived<[Filter, string][]>([['all', 'All'], ...(gapsKnown ? [['gaps', 'Gaps'] as [Filter, string]] : []), ['pending', 'Pending']]);
  let open = $state.raw<Record<string, boolean>>({});
  let nav: HTMLElement;

  interface Group { key: string; label: string; count: string; items: { item: RequirementItem; tag: string }[] }
  const groups = $derived.by((): Group[] => {
    if (filter === 'pending') {
      return index.changes.map((c) => ({
        key: `change ${c.name}`.toLowerCase(), label: c.name, count: String(c.added.length + c.modified.length + c.removed.length),
        items: [...c.added.map((item) => ({ item, tag: '' })), ...c.modified.map((item) => ({ item, tag: 'modified' })), ...c.removed.map((item) => ({ item, tag: 'removed or renamed' }))],
      }));
    }
    return index.capabilities.flatMap((c) => {
      const items = c.items.filter((i) => !i.change && (filter === 'all' || !complete(i))).map((item) => ({ item, tag: '' }));
      const count = filter === 'gaps' || !gapsKnown ? String(items.length) : `${c.totals.complete} of ${c.totals.requirements}`;
      return items.length ? [{ key: c.name.toLowerCase(), label: c.name, count, items }] : [];
    });
  });

  // Following a link into a capability opens it.
  $effect(() => {
    if (!current) return;
    const opened = { [current]: true, ...(change && { [`change ${change}`.toLowerCase()]: true }) };
    untrack(() => (open = { ...open, ...opened }));
  });
  // Pending requirements are only in their own list.
  $effect(() => {
    const [to, pending] = [id, change];
    untrack(() => {
      if (pending) filter = 'pending';
      else if (to && filter === 'pending') filter = 'all';
    });
  });
  $effect(() => {
    void [id, filter, open];
    nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  });
</script>

{#snippet row(item: RequirementItem)}
  <li><a href={requirementHref(item.id, item.change)} aria-current={item.change === change && same(own, item.id) ? 'page' : undefined}><Mark {item} /><span>{item.name}</span></a></li>
{/snippet}

<div bind:this={nav}>
  <Switch label="Filter" options={filters} value={filter} pick={(f) => (filter = f)} />
  <ul class="tree">
    {#each groups as g (g.key)}
      {const on = $derived(open[g.key] ?? false)}
      <li>
        <button type="button" class="group" aria-expanded={on} onclick={() => (open = { ...open, [g.key]: !on })}><span>{g.label}</span><span class="count">{g.count}</span></button>
        {#if on}
          <ul>
            {#each g.items as { item, tag } (`${item.id} ${tag}`)}
              {#if filter === 'pending'}<li class="tagged"><ul>{@render row(item)}</ul>{#if tag}<span class="muted">{tag}</span>{/if}</li>{:else}{@render row(item)}{/if}
            {/each}
          </ul>
        {/if}
      </li>
    {/each}
  </ul>
  {#if filter === 'pending' && groups.length === 0}<p class="muted">No pending requirements.</p>{/if}
  {#if filter === 'gaps' && groups.length === 0}<p class="muted">No gaps.</p>{/if}
</div>
