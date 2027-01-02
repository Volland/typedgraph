<!-- The figures of `tg trace`, worst capabilities first. A part of the bar shows the requirements it stands for. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Overview page]] {reviewed: "fp:0ad8c4295849"}
  // @tg: implements:: [[openspec:explorer#Requirements behind a figure]] {reviewed: "fp:0ad8c4295849"}
  import { typeIcon } from '../icons.js';
  import type { Index, RequirementItem } from '../types.js';
  import Icon from './Icon.svelte';
  import NoSpecs from './NoSpecs.svelte';
  import { capabilityHref, requirementHref } from './site.js';
  import { complete, linkedAreas, plural } from './text.js';

  const { index }: { index: Index } = $props();
  const t = $derived(index.totals);
  const areas = $derived(linkedAreas(index.show));
  /** Rows shown before the reader asks for all. */
  const FIRST = 12;
  /** Long enough to cross the gap between two parts. */
  const LEAVE_MS = 80;

  interface Part { key: string; n: number; text: string; has: (r: RequirementItem) => boolean }
  const parts = $derived.by((): Part[] => {
    const neither = (r: RequirementItem): boolean => !r.code && !r.tested;
    if (areas === 'code and tests') {
      return [
        { key: 'complete', n: t.complete, text: 'with code and a test for every scenario', has: complete },
        { key: 'code-only', n: t.codeOnly, text: 'with code, but a scenario has no test', has: (r) => !!r.code && !r.tested },
        { key: 'tests-only', n: t.testsOnly, text: 'with tests, but no code linked', has: (r) => !r.code && !!r.tested },
        { key: 'neither', n: t.neither, text: 'lacking both', has: neither },
      ];
    }
    if (areas === 'code') return [{ key: 'complete', n: t.complete, text: 'with code linked', has: complete }, { key: 'neither', n: t.neither, text: 'with no code linked', has: neither }];
    return areas ? [{ key: 'complete', n: t.complete, text: 'with a test for every scenario', has: complete }, { key: 'neither', n: t.neither, text: 'where a scenario has no test', has: neither }] : [];
  });
  const of = (n: number, all: number): string => `${n} of ${all}`;
  const active = (items: RequirementItem[]): RequirementItem[] => items.filter((i) => !i.change);
  const capabilities = $derived([...index.capabilities].filter((c) => c.totals.requirements > 0).sort((a, b) => b.totals.requirements - b.totals.complete - (a.totals.requirements - a.totals.complete) || a.name.localeCompare(b.name)));

  let hovered = $state<string | null>(null);
  let pinned = $state<string | null>(null);
  let all = $state(false);
  let leaving: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(leaving));
  const lit = $derived(hovered ?? pinned);
  const part = $derived(parts.find((p) => p.key === lit));
  const listed = $derived(part ? capabilities.flatMap((c) => active(c.items).filter(part.has).map((item) => ({ item, capability: c.name }))) : []);
  const rows = $derived(part ? listed.length : capabilities.length);
  $effect(() => {
    void lit;
    all = false;
  });
  function enter(e: PointerEvent, key: string): void {
    if (e.pointerType === 'touch') return;
    clearTimeout(leaving);
    hovered = key;
  }
  function leave(): void {
    clearTimeout(leaving);
    leaving = setTimeout(() => (hovered = null), LEAVE_MS);
  }
  const pin = (key: string): void => void (pinned = pinned === key ? null : key);
</script>

{#if index.capabilities.length === 0}
  <NoSpecs {index} />
{:else}
  <div class="wide">
    <h1 tabindex="-1">{areas ? `${t.complete} of ${plural(t.requirements, 'requirement')} ${t.complete === 1 ? 'is' : 'are'} linked to ${areas}` : plural(t.requirements, 'requirement')}</h1>
    {#if areas}
      <p class="muted">{t.testedScenarios === null ? '' : `${t.testedScenarios} of ${plural(t.scenarios, 'scenario')} have a test. `}A link says that {areas === 'code' ? 'code' : areas === 'tests' ? 'a test' : 'code or a test'} names the requirement, not that {t.testedScenarios === null ? 'the code is right' : 'the test passes'}.</p>
      <div class={['bar', { lit }]} role="img" aria-label={parts.map((p) => `${p.n} ${p.text}`).join('; ')}>
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions: the buttons below do the same -->
        {#each parts as p (p.key)}{#if p.n > 0}<span class={[p.key, { on: lit === p.key }]} style:flex-grow={p.n} onpointerenter={(e) => enter(e, p.key)} onpointerleave={leave} onclick={() => pin(p.key)}></span>{/if}{/each}
      </div>
      <ul class="legend">
        {#each parts as p (p.key)}<li><button type="button" class={['seg', { on: lit === p.key }]} aria-pressed={pinned === p.key} onpointerenter={(e) => enter(e, p.key)} onpointerleave={leave} onclick={() => pin(p.key)}><span class={['swatch', p.key]}></span>{p.n} {p.text}</button></li>{/each}
        <!-- The hint keeps its room, so that nothing moves when it or the button appears. -->
        <li class="set"><span class={['hint', { idle: pinned || !hovered }]} aria-hidden="true"><Icon of={{ icon: 'mouse-pointer', label: '' }} quiet />Click to set filter</span>{#if pinned}<button type="button" class="seg clear" onclick={() => { pinned = hovered = null; }}><Icon of={{ icon: 'x', label: '' }} quiet />Clear filter</button>{/if}</li>
      </ul>
    {/if}
    <div class="columns">
      <section>
        {#if part}
          <h2>Requirements {part.text}</h2>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex: the keyboard has to scroll it -->
          <div class="scroll-x" tabindex="0" role="region" aria-label="Requirements">
            <table>
              <thead><tr><th scope="col">Requirement</th><th scope="col" class="word">Capability</th>{#if index.show.code !== 'off'}<th scope="col">Code linked</th>{/if}{#if t.testedScenarios !== null}<th scope="col">Scenarios with a test</th>{/if}</tr></thead>
              <tbody>
                {#each all ? listed : listed.slice(0, FIRST) as { item, capability } (item.id)}
                  <tr>
                    <th scope="row" class="entry"><Icon of={typeIcon('Requirement')} /><a href={requirementHref(item.id)}>{item.name}</a></th>
                    <td class="word muted">{capability}</td>
                    {#if item.places !== null}<td class={{ lacks: !item.places }}>{item.places ? plural(item.places, 'place') : 'None'}</td>{/if}
                    {#if item.testedScenarios !== null}<td class={{ lacks: !item.tested }}>{of(item.testedScenarios, item.scenarios)}</td>{/if}
                  </tr>
                {:else}<tr><td class="word muted" colspan="4">None</td></tr>{/each}
              </tbody>
            </table>
          </div>
        {:else}
          <h2>{areas ? 'Capabilities with the most gaps' : 'Capabilities'}</h2>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex: the keyboard has to scroll it -->
          <div class="scroll-x" tabindex="0" role="region" aria-label="Capabilities">
            <table>
              <thead><tr><th scope="col">Capability</th>{#if areas}<th scope="col">Gaps</th>{:else}<th scope="col">Requirements</th>{/if}{#if index.show.code !== 'off'}<th scope="col">Code linked</th>{/if}{#if t.testedScenarios !== null}<th scope="col">All scenarios tested</th><th scope="col">Scenarios with a test</th>{/if}</tr></thead>
              <tbody>
                {#each all ? capabilities : capabilities.slice(0, FIRST) as c (c.name)}
                  {const gaps = $derived(c.totals.requirements - c.totals.complete)}
                  <tr>
                    <th scope="row" class="entry"><Icon of={typeIcon('Capability')} /><a href={capabilityHref(c.name)}>{c.name}</a></th>
                    {#if areas}<td class={{ lacks: gaps }}>{gaps}</td>{:else}<td>{c.totals.requirements}</td>{/if}
                    {#if index.show.code !== 'off'}<td>{of(active(c.items).filter((i) => i.code).length, c.totals.requirements)}</td>{/if}
                    {#if c.totals.testedScenarios !== null}<td>{of(active(c.items).filter((i) => i.tested).length, c.totals.requirements)}</td><td>{of(c.totals.testedScenarios, c.totals.scenarios)}</td>{/if}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
        {#if rows > FIRST && !all}<button type="button" class="all" onclick={() => (all = true)}>All {rows} {part ? 'requirements' : 'capabilities'}</button>{/if}
      </section>
      <section>
        <h2>Pending changes</h2>
        {#if index.changes.length === 0}<p class="muted">No unarchived change touches a requirement.</p>{/if}
        <ul class="changes">
          {#each index.changes as c (c.name)}
            {const first = $derived(c.added[0] ?? c.modified[0] ?? c.removed[0]!)}
            {const counts = $derived([c.added.length && `${c.added.length} added`, c.modified.length && `${c.modified.length} modified`, c.removed.length && `${c.removed.length} removed or renamed`].filter(Boolean))}
            <li class="entry"><Icon of={typeIcon('Change')} /><a data-change={c.name} href={requirementHref(first.id, first.change)}>{c.name}</a><span class="muted">{plural(c.added.length + c.modified.length + c.removed.length, 'requirement')}: {counts.join(', ')}</span></li>
          {/each}
        </ul>
        {#if index.changes.length && areas}<p class="muted small">Pending requirements are not counted in the figures above.</p>{/if}
      </section>
    </div>
  </div>
{/if}
