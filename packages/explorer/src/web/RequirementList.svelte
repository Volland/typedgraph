<!-- The requirements by capability, or by change for the pending ones. -->
<script lang="ts" module>
  export type Filter = 'all' | 'gaps' | 'pending';
</script>

<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Requirement list]]
  import { tick, untrack } from 'svelte';
  import type { Change, Index, RequirementItem } from '../types.js';
  import { typeIcon } from '../icons.js';
  import { capabilityId, capabilityOf } from '../links.js';
  import Icon from './Icon.svelte';
  import Mark from './Mark.svelte';
  import { here } from './router.svelte.js';
  import { capabilityHref, requirementHref } from './site.js';
  import Switch from './Switch.svelte';
  import { complete, linkedAreas, plural } from './text.js';

  let { index, filter = $bindable() }: { index: Index; filter: Filter } = $props();
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const id = $derived(here().params.get('id') ?? '');
  const own = $derived(id.split('#').slice(0, 2).join('#'));
  /** The first requirement of the capability that is shown as a whole; only pending when it has no active one. */
  const spec = $derived(index.capabilities.find((c) => same(c.name, capabilityOf(id) ?? ''))?.items[0]);
  const change = $derived(here().params.get('change') ?? (spec ?? index.capabilities.flatMap((c) => c.items).find((i) => same(i.id, own)))?.change ?? null);
  const current = $derived((/^openspec:([^#]+)/i.exec(id)?.[1] ?? '').toLowerCase());
  const gapsKnown = $derived(linkedAreas(index.show) !== '');
  const GAPS: Record<string, string> = { 'code and tests': 'with no code linked, or with a scenario that has no test', code: 'with no code linked', tests: 'with a scenario that has no test' };
  const filters = $derived<{ key: Filter; text: string; about: string }[]>([
    { key: 'all', text: 'All', about: 'Shows all requirements except the pending ones' },
    ...(gapsKnown ? [{ key: 'gaps' as const, text: 'Gaps', about: `Shows only requirements ${GAPS[linkedAreas(index.show)]}` }] : []),
    { key: 'pending', text: 'Pending', about: 'Shows only requirements that a pending change adds, modifies or removes' },
  ]);
  let open = $state.raw<Record<string, boolean>>({});
  let nav: HTMLElement;
  const uid = $props.id();
  const COMPLETE: Record<string, string> = { 'code and tests': 'code is linked, and every scenario has a test', code: 'code is linked', tests: 'every scenario has a test' };
  const size = (c: Change): number => c.added.length + c.modified.length + c.removed.length;

  interface Group { key: string; label: string; count: string; about: string; specs: { name: string; text: string }[]; items: { item: RequirementItem; tag: string }[] }
  const groups = $derived.by((): Group[] => {
    if (filter === 'pending') {
      return index.changes.map((c) => ({
        key: `change ${c.name}`.toLowerCase(), label: c.name, count: String(size(c)), about: `${plural(size(c), 'requirement')} in this change`,
        // What only this change has is in no other list.
        specs: index.capabilities.filter((s) => !s.totals.requirements && s.items.some((i) => i.change === c.name)).map(({ name }) => ({ name, text: `Overview of ${name}` })),
        items: [...c.added.map((item) => ({ item, tag: '' })), ...c.modified.map((item) => ({ item, tag: 'modified' })), ...c.removed.map((item) => ({ item, tag: 'removed or renamed' }))],
      }));
    }
    return index.capabilities.flatMap((c) => {
      const items = c.items.filter((i) => !i.change && (filter === 'all' || !complete(i))).map((item) => ({ item, tag: '' }));
      const count = filter === 'gaps' || !gapsKnown ? String(items.length) : `${c.totals.complete} of ${c.totals.requirements}`;
      const about = filter === 'gaps' ? `${plural(items.length, 'requirement has', 'requirements have')} gaps` : !gapsKnown ? plural(items.length, 'requirement')
        : `${c.totals.complete} of ${plural(c.totals.requirements, 'requirement')} ${c.totals.complete === 1 ? 'is' : 'are'} complete (i.e. ${COMPLETE[linkedAreas(index.show)]})`;
      return items.length ? [{ key: c.name.toLowerCase(), label: c.name, count, about, specs: [{ name: c.name, text: 'Overview' }], items }] : [];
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
  /** The entry that was brought into view last: another one is there at once, like its page. */
  let seen = '';
  $effect(() => {
    void [id, filter, open];
    // The group that an effect above opened is drawn only after this one.
    void tick().then(() => {
      const entry = nav?.querySelector('[aria-current]');
      if (!entry) return;
      entry.scrollIntoView({ block: 'nearest', behavior: seen === id ? 'auto' : 'instant' });
      seen = id;
    });
  });
</script>

{#snippet row(item: RequirementItem)}
  <li><a href={requirementHref(item.id, item.change)} aria-current={item.change === change && same(own, item.id) ? 'page' : undefined}><Mark {item} /><span>{item.name}</span></a></li>
{/snippet}

<div bind:this={nav}>
  <Switch label="Filter" options={filters} value={filter} pick={(f) => (filter = f)} />
  <ul class="tree">
    {#each groups as g, i (g.key)}
      {const on = $derived(open[g.key] ?? false)}
      <li>
        <div class="cap">
          <button type="button" class="group" aria-expanded={on} aria-describedby={`${uid}-${i}`} data-capability={filter === 'pending' ? undefined : g.label} onclick={() => (open = { ...open, [g.key]: !on })}>{g.label}</button>
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions: the button beside it does the same -->
          <span class="count" onclick={() => (open = { ...open, [g.key]: !on })}>{g.count}</span><span class="tip" role="tooltip" id={`${uid}-${i}`}>{g.about}</span>
          <svg class="chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" /></svg>
        </div>
        {#if on}
          <ul>
            {#each g.specs as s (s.name)}<li><a href={capabilityHref(s.name)} aria-label={`Overview of ${s.name}`} aria-current={same(id, capabilityId(s.name)) ? 'page' : undefined}><Icon of={typeIcon('Capability')} quiet /><span>{s.text}</span></a></li>{/each}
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
