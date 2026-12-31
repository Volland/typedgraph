import type { ComponentChildren } from 'preact';
import { docHref, requirementHref } from '../links.js';
import type { Doc, Index, Requirement, Scenario, SectionLink } from '../types.js';
import { useApi } from './api.js';
import { Copy, Html, MarkdownView, PlaceCard, plural, SectionItem, SourceView, Switch, Trouble, WordView } from './parts.js';
import { navigate, usePlace, withParams } from './router.js';

/** The middle and right panes of a page; `open` says that the reader chose what is on the right. */
export interface Panes {
  title: string;
  main: ComponentChildren;
  side: ComponentChildren;
  open: boolean;
  /** Changes when another thing is shown, so that the pane starts at the top. */
  key: string;
  ready: boolean;
}

const LOADING: Panes = { title: '', main: null, side: null, open: false, key: '', ready: false };

/** Page or Markdown, kept in the address. */
function ViewSwitch() {
  const place = usePlace();
  const view = place.params.get('view') === 'markdown' ? 'markdown' : 'page';
  return <Switch label="View as" options={[['page', 'Page'], ['markdown', 'Markdown']]} value={view} pick={(v) => navigate(withParams(place, { view: v === 'page' ? null : v }))} />;
}

/** The figures of `tg trace`, worst capabilities first. */
// @tg: implements:: [[openspec:explorer#Overview page]]
export function overview(index: Index): Panes {
  const t = index.totals;
  const share = (n: number): string => `${(100 * n) / Math.max(1, t.requirements)}%`;
  const gaps = [...index.capabilities].filter((c) => c.totals.requirements > 0).sort((a, b) => b.totals.requirements - b.totals.complete - (a.totals.requirements - a.totals.complete) || a.name.localeCompare(b.name));
  const bars: [string, number, string][] = [['complete', t.complete, 'code and every scenario tested'], ['code-only', t.codeOnly, 'code, but scenarios without a test'], ['tests-only', t.testsOnly, 'tests, but no code'], ['neither', t.neither, 'neither']];
  return {
    title: 'Overview',
    key: 'overview',
    ready: true,
    open: false,
    side: null,
    main: index.capabilities.length === 0 ? <NoSpecs index={index} /> : (
      <div class="wide">
        <h1>{t.complete} of {plural(t.requirements, 'requirement')} linked to code and tests</h1>
        <p class="muted">{t.testedScenarios} of {plural(t.scenarios, 'scenario')} have a test. A link says that code or a test names the requirement, not that the test passes.</p>
        <div class="bar" aria-hidden="true">{bars.map(([k, n]) => n > 0 && <span key={k} class={k} style={{ width: share(n) }} />)}</div>
        <ul class="legend">{bars.map(([k, n, text]) => <li key={k}><span class={`swatch ${k}`} /><strong>{n}</strong> {text}</li>)}</ul>
        <div class="columns">
          <section>
            <h2>Capabilities with the most gaps</h2>
            <div class="scroll-x" tabIndex={0} role="region" aria-label="Capabilities">
              <table>
                <thead><tr><th scope="col">Capability</th><th scope="col">With gaps</th><th scope="col">Requirements</th><th scope="col">Scenarios with a test</th></tr></thead>
                <tbody>
                  {gaps.map((c) => (
                    <tr key={c.name}>
                      <th scope="row"><a href={requirementHref(c.items[0]!.id, c.items[0]!.change)}>{c.name}</a></th>
                      <td>{c.totals.requirements - c.totals.complete}</td>
                      <td>{c.totals.requirements}</td>
                      <td>{c.totals.testedScenarios} of {c.totals.scenarios}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h2>Pending changes</h2>
            {index.changes.length === 0 && <p class="muted">No unarchived change touches a requirement.</p>}
            <ul class="links">
              {index.changes.map((c) => {
                const first = c.added[0] ?? c.modified[0] ?? c.removed[0]!;
                const parts = [c.added.length && `${c.added.length} added`, c.modified.length && `${c.modified.length} modified`, c.removed.length && `${c.removed.length} removed or renamed`].filter(Boolean);
                return <li key={c.name}><a href={requirementHref(first.id, first.change)}>{c.name}</a><span class="muted">{plural(c.added.length + c.modified.length + c.removed.length, 'requirement')}: {parts.join(', ')}</span></li>;
              })}
            </ul>
          </section>
        </div>
      </div>
    ),
  };
}

const NoSpecs = ({ index }: { index: Index }) => (
  <div class="empty">
    <h1>No requirements yet</h1>
    <p><code>openspec/specs</code> has no requirements in this project.</p>
    {index.docs[0] && <p>You can still <a href={docHref(index.docs[0].id)}>read the design docs</a>.</p>}
  </div>
);

function ScenarioPart({ s, selected, id }: { s: Scenario; selected: string | null; id: string }) {
  return (
    <section class={`scenario${id.toLowerCase() === s.id.toLowerCase() ? ' target' : ''}`}>
      <h3><a href={requirementHref(s.id)}>{s.name}</a>{s.change && <span class="tag">added by {s.change}</span>}</h3>
      {s.steps ? <dl class="steps">{s.steps.map((x, i) => <div key={i}><dt>{x.word}</dt><dd><Html html={x.html} /></dd></div>)}</dl> : <Html class="text" html={s.html} />}
      {s.tests.length ? s.tests.map((t) => <PlaceCard key={`${t.file}:${t.line}`} place={t} selected={selected} />) : <p class="gap-text">No test</p>}
    </section>
  );
}

/** One requirement: its text, each scenario with its tests, its code and its design intent. */
// @tg: implements:: [[openspec:explorer#Requirement page]]
// @tg: implements:: [[openspec:explorer#Links are not results]]
export function useRequirement(index: Index | null, active: boolean, wide: boolean): Panes {
  const { params } = usePlace();
  const id = params.get('id');
  const change = params.get('change');
  const r = useApi<Requirement>(active && id ? `/api/requirement?id=${encodeURIComponent(id)}${change ? `&change=${encodeURIComponent(change)}` : ''}` : null);
  if (!active || !index) return LOADING;
  if (!id) {
    return {
      title: 'Requirements', key: '', ready: true, open: false, side: null,
      main: index.capabilities.length === 0 ? <NoSpecs index={index} /> : <div class="empty"><h1>Requirements</h1><p>Choose a requirement from the list, or press <kbd>/</kbd> to search.</p></div>,
    };
  }
  if (!r) return { ...LOADING, key: id };
  if ('problem' in r) return { title: 'Not found', key: id, ready: true, open: false, side: null, main: <Trouble problem={r.problem} href={(x) => requirementHref(x)} /> };
  const q = r.data;
  const word = params.get('word');
  const chosen = params.get('src');
  const first = q.code[0] ?? q.tests[0] ?? q.scenarios.flatMap((s) => s.tests)[0];
  const src = chosen ?? (wide && !word && first ? `${first.file}:${first.line}` : null);
  const is = (p: { file: string; line: number }): boolean => `${p.file}:${p.line}` === src;
  const scenario = q.scenarios.find((s) => s.tests.some(is));
  const relation = q.code.some(is) ? 'Implements this requirement' : scenario ? `Verifies the scenario ${scenario.name}` : q.tests.some(is) ? 'Verifies this requirement' : q.intent.some(is) || q.files.some(is) ? 'Explains this requirement' : undefined;
  const tested = q.scenarios.filter((s) => s.tests.length).length;
  const explained = q.intent.length + q.files.length;
  return {
    title: q.name,
    key: `${q.id} ${q.change ?? ''}`,
    ready: true,
    open: !!(chosen || word),
    side: word ? <WordView word={word} /> : src ? <SourceView at={src} relation={relation} from={q.id} /> : <p class="pad muted">Choose code, a test or a section to read it here.</p>,
    main: (
      <article>
        <p class="crumbs">{q.capability} / <code>{q.file}:{q.line}</code></p>
        <div class={`heading${params.get('view') === 'markdown' ? ' stays' : ''}`}><h1 tabIndex={-1}>{q.name}</h1><ViewSwitch /></div>
        <ul class="state">
          <li class={q.code.length ? 'ok' : 'gap-text'}>{q.code.length ? `Code linked in ${plural(q.code.length, 'place')}` : 'No code linked'}</li>
          <li class={tested === q.scenarios.length ? 'ok' : 'gap-text'}>{tested} of {plural(q.scenarios.length, 'scenario')} {q.scenarios.length === 1 ? 'has' : 'have'} a test</li>
          <li class={explained ? 'ok' : 'muted'}>{explained ? `Explained in ${plural(explained, 'section')}` : 'No design intent linked'}</li>
        </ul>
        {q.change && <p class="note">Pending in the change <strong>{q.change}</strong>{q.replacesActive && <>. It would replace <a href={requirementHref(q.id)}>the current version</a></>}.</p>}
        {q.changedBy.map((c) => <p class="note" key={c.change + c.kind}>The pending change <strong>{c.change}</strong> {c.kind === 'modifies' ? <>modifies this requirement. <a href={requirementHref(q.id, c.change)}>See the pending version</a></> : 'removes or renames this requirement'}.</p>)}
        {params.get('view') === 'markdown' ? <MarkdownView file={q.file} line={q.line} /> : (
          <>
            <Html class="text statement" html={q.html} />
            <h2>Scenarios and their tests</h2>
            {q.scenarios.length === 0 && <p class="gap-text">No scenarios</p>}
            {q.scenarios.map((s) => <ScenarioPart key={s.id} s={s} selected={src} id={id} />)}
            {q.tests.length > 0 && <><h2>Tests of the whole requirement</h2><div class="cards">{q.tests.map((t) => <PlaceCard key={`${t.file}:${t.line}`} place={t} selected={src} />)}</div></>}
            <h2>Implementing code</h2>
            {q.code.length ? <div class="cards">{q.code.map((t) => <PlaceCard key={`${t.file}:${t.line}`} place={t} selected={src} />)}</div> : (
              <div class="todo"><p>No code names this requirement. Put this comment above the function that implements it:</p><pre tabIndex={0}><code>{q.annotation}</code></pre><Copy text={q.annotation} label="Copy line" /></div>
            )}
            {q.other.length > 0 && <><h2>Other links from code</h2><div class="cards">{q.other.map((o) => <div key={`${o.type}${o.place.file}:${o.place.line}`}><span class="muted">{o.type}</span><PlaceCard place={o.place} selected={src} /></div>)}</div></>}
            <h2>Design intent</h2>
            {explained === 0 && <p class="muted">No section links to this requirement or shares its code.</p>}
            {q.intent.map((s) => <IntentCard key={s.id} s={s} selected={src}>{s.direct ? 'Links to this requirement' : <>Found through the code: {s.through.map((c, i) => <>{i > 0 && ', '}<code>{c}</code></>)} {s.through.length === 1 ? 'implements' : 'implement'} both</>}</IntentCard>)}
            {q.files.map((s) => <IntentCard key={s.id} s={s} selected={src}>Names this requirement in its frontmatter</IntentCard>)}
            {q.capabilityFiles.length > 0 && <p class="muted">The whole capability {q.capability} is explained in {q.capabilityFiles.map((s, i) => <>{i > 0 && ', '}<a href={docHref(s.id)}>{s.file}</a></>)}.</p>}
          </>
        )}
      </article>
    ),
  };
}

function IntentCard({ s, selected, children }: { s: SectionLink; selected: string | null; children: ComponentChildren }) {
  const place = usePlace();
  const at = `${s.file}:${s.line}`;
  return (
    <div class="intent">
      <a class="card" href={withParams(place, { src: at, word: null })} aria-current={selected === at ? 'true' : undefined}>
        <span><strong>{s.title}</strong> <span class="muted">{[...s.types, ...(s.path.length ? [`in ${s.path.join(' / ')}`] : [])].join(' ')}</span></span>
        <span>{s.summary}</span>
        <span class="muted">{children}</span>
      </a>
      <a class="more" href={docHref(s.id)}>Read the section</a>
    </div>
  );
}

/** One section of the docs folder, with everything linked to it. */
// @tg: implements:: [[openspec:explorer#Design doc pages]]
export function useDoc(index: Index | null, active: boolean): Panes {
  const place = usePlace();
  const { params } = place;
  const id = params.get('id') ?? index?.docs[0]?.id ?? null;
  const r = useApi<Doc>(active && id ? `/api/doc?id=${encodeURIComponent(id)}` : null);
  if (!active || !index) return LOADING;
  if (!id) return { title: 'Design docs', key: '', ready: true, open: false, side: null, main: <div class="empty"><h1>No design docs yet</h1><p><code>{index.docsDir}/</code> has no sections.</p></div> };
  if (!r) return { ...LOADING, key: id };
  if ('problem' in r) return { title: 'Not found', key: id, ready: true, open: false, side: null, main: <Trouble problem={r.problem} href={docHref} /> };
  const d = r.data;
  const word = params.get('word');
  const src = params.get('src');
  const list = (title: string, items: { type: string; place: Doc['code'][number]['place'] }[]): ComponentChildren => items.length > 0 && (
    <div class="pad part"><h2>{title}</h2>{items.map((c) => <div key={`${c.place.file}:${c.place.line}`} class="typed"><span class="muted">{c.type}</span><PlaceCard place={c.place} selected={null} /></div>)}</div>
  );
  return {
    title: d.section.title,
    key: d.section.id,
    ready: true,
    open: !!(src || word),
    side: word || src ? (
      <><p class="pad back-links"><a href={withParams(place, { src: null, word: null })}>Back to the section's links</a></p>{word ? <WordView word={word} /> : <SourceView at={src!} from={d.section.id} />}</>
    ) : (
      <>
        <div class="pad part">
          <h2>Requirements it explains</h2>
          {d.capabilities.length > 0 && <p>The file names {d.capabilities.length === 1 ? 'the capability' : 'the capabilities'} {d.capabilities.join(', ')}.</p>}
          {d.requirements.length === 0 && <p class="muted">None linked to this section.</p>}
          <ul class="links">{d.requirements.map((q) => <li key={q.id}><a href={requirementHref(q.id, q.change)}>{q.name}</a><span class="muted">{q.capability}{q.change && `, pending in ${q.change}`}{q.direct ? ', linked directly' : <>, through <code>{q.through.join(', ')}</code></>}</span></li>)}</ul>
        </div>
        {list('Code linked to it', d.code)}
        {list('Tests linked to it', d.tests)}
        {d.backlinks.length > 0 && <div class="pad part"><h2>Sections that link here</h2><ul class="links">{d.backlinks.map((s) => <SectionItem key={s.id} s={s} />)}</ul></div>}
      </>
    ),
    main: (
      <article>
        <p class="crumbs">{d.parents.map((p) => <><a href={docHref(p.id)}>{p.title}</a> / </>)}<code>{d.section.file}:{d.section.line}</code></p>
        <div class={`heading${params.get('view') === 'markdown' ? ' stays' : ''}`}><h1 tabIndex={-1}>{d.section.title}</h1><ViewSwitch /></div>
        {d.section.types.length > 0 && <p class="types">{d.section.types.join(', ')}</p>}
        {params.get('view') === 'markdown' ? <MarkdownView file={d.section.file} line={d.section.line} /> : (
          <>
            <Html class="text" html={d.html} />
            {d.children.length > 0 && <><h2>Subsections</h2><ul class="children">{d.children.map((c) => <li key={c.id}><a href={docHref(c.id)}>{c.title}</a><span>{c.summary}</span></li>)}</ul></>}
          </>
        )}
      </article>
    ),
  };
}

/** A source file opened from search or a link in the docs. */
export function sourcePage(at: string, word: string | null): Panes {
  return { title: at.split('/').pop() ?? at, key: at, ready: true, open: !!word, side: word ? <WordView word={word} /> : null, main: <article class="source-page"><SourceView at={at} page /></article> };
}
