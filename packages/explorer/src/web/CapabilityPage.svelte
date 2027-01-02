<!-- A capability as a whole: what it is for, its requirements in short, and the docs on it. -->
<script lang="ts">
  // @tg: implements:: [[openspec:explorer#Capability page]] {reviewed: "fp:4c9c0b45292d"}
  import { typeIcon } from '../icons.js';
  import type { CapabilityView, ListedRequirement } from '../types.js';
  import FilePath from './FilePath.svelte';
  import Html from './Html.svelte';
  import Icon from './Icon.svelte';
  import Mark from './Mark.svelte';
  import MarkdownView from './MarkdownView.svelte';
  import SectionItem from './SectionItem.svelte';
  import { requirementHref } from './site.js';
  import { codeParts, plural } from './text.js';
  import ViewSwitch from './ViewSwitch.svelte';

  const { spec, markdown, docs }: { spec: CapabilityView; markdown: boolean; docs: boolean } = $props();
  const active = $derived(spec.requirements.filter((r) => !r.change));
  const pending = $derived(spec.requirements.filter((r) => r.change));
  /** A capability that only a change has is described by what that change adds. */
  const counted = $derived(active.length ? active : pending);
  const changes = $derived([...new Set(pending.map((r) => r.change))]);
  const withCode = $derived(counted.some((r) => r.code === null) ? null : counted.filter((r) => r.code).length);
  const scenarios = $derived(counted.reduce((n, r) => n + r.scenarios, 0));
  const tested = $derived(counted.some((r) => r.testedScenarios === null) ? null : counted.reduce((n, r) => n + r.testedScenarios!, 0));
  const tests = (of: number, all: number): string => `${of} of ${plural(all, 'scenario')} ${all === 1 ? 'has' : 'have'} a test`;
</script>

{#snippet list(items: ListedRequirement[])}
  <ul class="requirements">
    {#each items as r (`${r.id} ${r.change}`)}
      <li>
        <Mark item={r} />
        <div>
          <h3><a class="told" href={requirementHref(r.id, r.change)}>{r.name}</a>{#if r.change && active.length}<span class="tag">added by {r.change}</span>{/if}</h3>
          <p>{#each codeParts(r.about) as t}{#if t.as === 'code'}<code>{t.text}</code>{:else}{t.text}{/if}{/each}</p>
          <p class="figures">
            {#if r.places !== null}<span class={r.places ? 'ok' : 'gap-text'}>{r.places ? `Code linked in ${plural(r.places, 'place')}` : 'No code linked'}</span>{/if}
            {#if r.testedScenarios !== null}<span class={r.tested ? 'ok' : 'gap-text'}>{r.scenarios === 1 ? `Its scenario has ${r.tested ? 'a' : 'no'} test` : r.scenarios ? tests(r.testedScenarios, r.scenarios) : 'No scenarios'}</span>{/if}
          </p>
        </div>
      </li>
    {/each}
  </ul>
{/snippet}

<article class={{ filled: markdown }}>
  <p class="crumbs"><FilePath file={spec.file} flows /></p>
  <div class="heading"><h1 tabindex="-1">{spec.name}</h1><ViewSwitch /></div>
  <ul class="types"><li><Icon of={typeIcon('Capability')} quiet />Capability</li></ul>
  <ul class="state">
    {#if withCode !== null}<li class={withCode === counted.length ? 'ok' : 'gap-text'}>Code linked for {withCode} of {plural(counted.length, 'requirement')}</li>{/if}
    {#if tested !== null}<li class={tested === scenarios ? 'ok' : 'gap-text'}>{tests(tested, scenarios)}</li>{/if}
    {#if spec.explained !== null}<li class={spec.explained ? 'ok' : 'muted'}>{spec.explained ? `Explained in ${plural(spec.explained, 'section')}` : 'No design intent linked'}</li>{/if}
  </ul>
  {#if !active.length}<p class="note">Pending in the {changes.length === 1 ? 'change' : 'changes'} <strong>{changes.join(', ')}</strong>.</p>{/if}
  {#if markdown}
    <MarkdownView file={spec.file} line={null} />
  {:else}
    <Html class="text statement" html={spec.html} />
    <h2>Requirements</h2>
    {@render list(counted)}
    {#if active.length && pending.length}<h2>Pending requirements</h2>{@render list(pending)}{/if}
    {#if docs}
      <h2>Design intent</h2>
      {#if spec.intent.length}<ul class="links">{#each spec.intent as s (s.id)}<SectionItem {s} how={s.how} />{/each}</ul>{:else}<p class="muted">No design doc lists this spec or links to one of its requirements.</p>{/if}
    {/if}
  {/if}
</article>
