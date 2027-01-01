<!-- The figures of `tg trace`, worst capabilities first. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Overview page]]
  import { typeIcon } from '../icons.js';
  import type { Index } from '../types.js';
  import Icon from './Icon.svelte';
  import NoSpecs from './NoSpecs.svelte';
  import { requirementHref } from './site.js';
  import { linkedAreas, plural } from './text.js';

  const { index }: { index: Index } = $props();
  const t = $derived(index.totals);
  const areas = $derived(linkedAreas(index.show));
  const gaps = $derived([...index.capabilities].filter((c) => c.totals.requirements > 0).sort((a, b) => b.totals.requirements - b.totals.complete - (a.totals.requirements - a.totals.complete) || a.name.localeCompare(b.name)));
  const bars = $derived<[string, number, string][]>(
    areas === 'code and tests' ? [['complete', t.complete, 'code and every scenario tested'], ['code-only', t.codeOnly, 'code, but scenarios without a test'], ['tests-only', t.testsOnly, 'tests, but no code'], ['neither', t.neither, 'neither']]
    : areas === 'code' ? [['complete', t.complete, 'with code'], ['neither', t.neither, 'without code']]
    : areas ? [['complete', t.complete, 'every scenario tested'], ['neither', t.neither, 'scenarios without a test']] : [],
  );
</script>

{#if index.capabilities.length === 0}
  <NoSpecs {index} />
{:else}
  <div class="wide">
    <h1 tabindex="-1">{areas ? `${t.complete} of ${plural(t.requirements, 'requirement')} linked to ${areas}` : plural(t.requirements, 'requirement')}</h1>
    {#if areas}
      <p class="muted">{t.testedScenarios === null ? '' : `${t.testedScenarios} of ${plural(t.scenarios, 'scenario')} have a test. `}A link says that {areas === 'code' ? 'code' : areas === 'tests' ? 'a test' : 'code or a test'} names the requirement, not that {t.testedScenarios === null ? 'the code is right' : 'the test passes'}.</p>
      <div class="bar" aria-hidden="true">{#each bars as [k, n] (k)}{#if n > 0}<span class={k} style:width={`${(100 * n) / Math.max(1, t.requirements)}%`}></span>{/if}{/each}</div>
      <ul class="legend">{#each bars as [k, n, text] (k)}<li><span class={['swatch', k]}></span><strong>{n}</strong> {text}</li>{/each}</ul>
    {/if}
    <div class="columns">
      <section>
        <h2>{areas ? 'Capabilities with the most gaps' : 'Capabilities'}</h2>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex: the keyboard has to scroll it -->
        <div class="scroll-x" tabindex="0" role="region" aria-label="Capabilities">
          <table>
            <thead><tr><th scope="col">Capability</th>{#if areas}<th scope="col">With gaps</th>{/if}<th scope="col">Requirements</th>{#if t.testedScenarios !== null}<th scope="col">Scenarios with a test</th>{/if}</tr></thead>
            <tbody>
              {#each gaps as c (c.name)}
                <tr>
                  <th scope="row" class="entry"><Icon of={typeIcon('Capability')} /><a href={requirementHref(c.items[0]!.id, c.items[0]!.change)}>{c.name}</a></th>
                  {#if areas}<td>{c.totals.requirements - c.totals.complete}</td>{/if}
                  <td>{c.totals.requirements}</td>
                  {#if t.testedScenarios !== null}<td>{c.totals.testedScenarios} of {c.totals.scenarios}</td>{/if}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>Pending changes</h2>
        {#if index.changes.length === 0}<p class="muted">No unarchived change touches a requirement.</p>{/if}
        <ul class="links">
          {#each index.changes as c (c.name)}
            {const first = $derived(c.added[0] ?? c.modified[0] ?? c.removed[0]!)}
            {const parts = $derived([c.added.length && `${c.added.length} added`, c.modified.length && `${c.modified.length} modified`, c.removed.length && `${c.removed.length} removed or renamed`].filter(Boolean))}
            <li class="entry"><Icon of={typeIcon('Change')} /><a href={requirementHref(first.id, first.change)}>{c.name}</a><span class="muted">{plural(c.added.length + c.modified.length + c.removed.length, 'requirement')}: {parts.join(', ')}</span></li>
          {/each}
        </ul>
      </section>
    </div>
  </div>
{/if}
