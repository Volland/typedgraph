import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Capability, DocFile, Index, RequirementItem, SearchHit } from '../types.js';
import { get, useApi, useStamp } from './api.js';
import { complete, Mark, Switch } from './parts.js';
import { overview, sourcePage, useDoc, useRequirement, type Panes } from './pages.js';
import { navigate, takeScroll, usePlace, withParams } from './router.js';
import { built, docHref, own, requirementHref } from './site.js';

function useMedia(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const l = (): void => set(m.matches);
    m.addEventListener('change', l);
    return () => m.removeEventListener('change', l);
  }, [query]);
  return on;
}

/** Names from every page: `/` to type, arrows to choose, Enter to open. */
// @tg: implements:: [[openspec:explorer#Explorer search]]
function Search() {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; hits: SearchHit[] } | null>(null);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const latest = useRef('');

  const look = async (q: string): Promise<SearchHit[]> => {
    if (!q.trim()) return [];
    const r = await get<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`);
    const hits = 'data' in r ? r.data : [];
    if (latest.current === q) {
      setFound({ query: q, hits });
      setAt(0);
    }
    return hits;
  };
  useEffect(() => {
    latest.current = query;
    const t = setTimeout(() => void look(query), 80);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input, textarea')) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => void document.getElementById(`hit-${at}`)?.scrollIntoView({ block: 'nearest' }), [at]);

  const go = (hit: SearchHit | undefined): void => {
    if (!hit) return;
    setOpen(false);
    setQuery('');
    input.current?.blur();
    navigate(own(hit.href));
  };
  const hits = query.trim() && found ? found.hits : [];
  const showing = open && query.trim() !== '' && found !== null;
  const key = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (hits.length) setAt((at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter') {
      // The answer may still be on its way for a fast typist.
      if (found?.query === query) go(hits[at]);
      else void look(query).then((h) => go(h[0]));
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  };
  return (
    <div class="search" onFocusOut={(e) => !(e.currentTarget as Element).contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <input ref={input} type="text" role="combobox" aria-label="Search" aria-expanded={showing} aria-controls="hits" aria-autocomplete="list" aria-activedescendant={showing && hits.length ? `hit-${at}` : undefined} placeholder="Find a requirement, section, file or symbol" autocomplete="off" spellcheck={false} value={query} onInput={(e) => { setQuery(e.currentTarget.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={key} />
      <kbd aria-hidden="true">/</kbd>
      <div class="hits" hidden={!showing}>
        <div id="hits" role="listbox" aria-label="Search results">
          {hits.map((h, i) => (
            <a key={h.href + h.title} id={`hit-${i}`} role="option" aria-selected={i === at} tabIndex={-1} href={own(h.href)} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(h); }}>
              <span class="kind">{h.kind}</span><span class="hit">{h.title}</span><span class="muted">{h.context}</span>
            </a>
          ))}
        </div>
        {hits.length === 0 && <p>No names match.</p>}
      </div>
    </div>
  );
}

type Filter = 'all' | 'gaps' | 'pending';

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function Row({ item, id, change }: { item: RequirementItem; id: string; change: string | null }) {
  const on = item.change === change && same(id.split('#').slice(0, 2).join('#'), item.id);
  return <li><a href={requirementHref(item.id, item.change)} aria-current={on ? 'page' : undefined}><Mark item={item} /><span>{item.name}</span></a></li>;
}

/** The requirements by capability, or by change for the pending ones. */
// @tg: implements:: [[openspec:explorer#Requirement list]]
function RequirementList({ index, filter, setFilter }: { index: Index; filter: Filter; setFilter: (f: Filter) => void }) {
  const { params } = usePlace();
  const id = params.get('id') ?? '';
  const change = params.get('change') ?? index.capabilities.flatMap((c) => c.items).find((i) => same(i.id, id.split('#').slice(0, 2).join('#')))?.change ?? null;
  const current = /^openspec:([^#]+)#/i.exec(id)?.[1] ?? '';
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // Following a link into a capability opens it.
  useEffect(() => { if (current) setOpen((o) => ({ ...o, [current.toLowerCase()]: true, ...(change && { [`change ${change}`.toLowerCase()]: true }) })); }, [current, change]);
  // Pending requirements are only in their own list.
  useEffect(() => { if (change) setFilter('pending'); else if (id && filter === 'pending') setFilter('all'); }, [id, change]);
  const nav = useRef<HTMLDivElement>(null);
  useEffect(() => nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), [id, filter, open]);
  const shown: { c: Capability; items: RequirementItem[] }[] = index.capabilities
    .map((c) => ({ c, items: c.items.filter((i) => (filter === 'gaps' ? !i.change && !complete(i) : !i.change)) }))
    .filter((x) => x.items.length);
  const group = (key: string, label: string, count: string, items: RequirementItem[], tag?: (i: RequirementItem) => string) => {
    const on = open[key.toLowerCase()] ?? false;
    return (
      <li key={key}>
        <button type="button" class="group" aria-expanded={on} onClick={() => setOpen({ ...open, [key.toLowerCase()]: !on })}><span>{label}</span><span class="count">{count}</span></button>
        {on && <ul>{items.map((i) => tag ? <li key={i.id} class="tagged"><ul><Row item={i} id={id} change={change} /></ul>{tag(i) && <span class="muted">{tag(i)}</span>}</li> : <Row key={i.id} item={i} id={id} change={change} />)}</ul>}
      </li>
    );
  };
  return (
    <div ref={nav}>
      <Switch label="Filter" options={[['all', 'All'], ['gaps', 'Gaps'], ['pending', 'Pending']]} value={filter} pick={setFilter} />
      <ul class="tree">
        {filter === 'pending'
          ? index.changes.map((c) => group(`change ${c.name}`, c.name, String(c.added.length + c.modified.length + c.removed.length), [...c.added, ...c.modified, ...c.removed], (i) => (c.added.includes(i) ? '' : c.modified.includes(i) ? 'modified' : 'removed or renamed')))
          : shown.map(({ c, items }) => group(c.name, c.name, filter === 'gaps' ? String(items.length) : `${c.totals.complete} of ${c.totals.requirements}`, items))}
      </ul>
      {filter === 'pending' && index.changes.length === 0 && <p class="muted">No pending requirements.</p>}
      {filter === 'gaps' && shown.length === 0 && <p class="muted">No gaps.</p>}
    </div>
  );
}

function DocList({ index, id }: { index: Index; id: string }) {
  const file = id.split('#')[0]!;
  const nav = useRef<HTMLDivElement>(null);
  useEffect(() => nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), [id]);
  const row = (d: DocFile) => {
    const on = same(d.file, file) || same(d.file.replace(/\.md$/, ''), file);
    return (
      <li key={d.file}>
        <a href={docHref(d.id)} aria-current={same(id, d.id) ? 'page' : undefined} class={on ? 'on' : undefined}><span>{d.file.slice(index.docsDir.length + 1).replace(/\.md$/, '')}</span></a>
        {on && <ul>{d.sections.map((s) => <li key={s.id}><a class={`d${Math.min(s.depth, 5)}`} href={docHref(s.id)} aria-current={same(id, s.id) ? 'page' : undefined}><span>{s.title}</span></a></li>)}</ul>}
      </li>
    );
  };
  return <div ref={nav}><p class="muted">{index.docsDir}</p><ul class="tree docs">{index.docs.map(row)}</ul></div>;
}

const VIEWS = [['/', 'Overview'], ['/requirements', 'Requirements'], ['/docs', 'Design docs']] as const;

// @tg: implements:: [[openspec:explorer#Addressable pages]]
// @tg: implements:: [[openspec:explorer#Small screens and assistive use]]
function App() {
  const place = usePlace();
  const stamp = useStamp();
  const wide = useMedia('(min-width: 1120px)');
  const loaded = useApi<Index>('/api/index');
  const index = loaded && 'data' in loaded ? loaded.data : null;
  const [filter, setFilter] = useState<Filter>('all');
  const [drawer, setDrawer] = useState(false);
  const requirement = useRequirement(index, place.path === '/requirements', wide);
  const doc = useDoc(index, place.path === '/docs');
  const panes: Panes | null = !index ? null : place.path === '/requirements' ? requirement : place.path === '/docs' ? doc : place.path === '/source' ? sourcePage(place.params.get('at') ?? '', place.params.get('word')) : overview(index);
  const key = `${place.path} ${panes?.key ?? ''}`;
  const ready = panes?.ready ?? false;
  const main = useRef<HTMLElement>(null);
  const side = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => { document.title = [panes?.title || 'Typed Graph Explorer', index?.project].filter(Boolean).join(' · '); }, [panes?.title, index?.project]);
  useEffect(() => setDrawer(false), [place]);
  // A new page starts at its top, or at its scenario, or where it was when going back to it.
  const id = place.params.get('id');
  useLayoutEffect(() => {
    if (!ready || !main.current) return;
    const back = takeScroll();
    const target = main.current.querySelector('.target');
    if (back !== null) main.current.scrollTop = back;
    else if (target) target.scrollIntoView({ block: 'start' });
    else main.current.scrollTop = 0;
    if (!first.current && back === null) main.current.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    first.current = false;
  }, [key, id, ready]);
  const beside = `${place.params.get('src')} ${place.params.get('word')}`;
  useLayoutEffect(() => {
    if (!side.current) return;
    side.current.scrollTop = 0;
    if (!wide && panes?.open) side.current.focus();
  }, [beside, key]);
  useEffect(() => {
    if (!drawer) return;
    const close = (e: KeyboardEvent): void => { if (e.key === 'Escape') setDrawer(false); };
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [drawer]);

  const listed = place.path === '/requirements' || place.path === '/docs';
  const back = withParams(place, { src: null, word: null });
  const open = !!panes?.open && !wide;
  const docsSide = place.path === '/docs';
  return (
    <div class="app">
      <header>
        {listed && <button type="button" class="button menu" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>List</button>}
        <strong class="project">{index?.project}</strong>
        <nav aria-label="Views">{VIEWS.map(([href, text]) => <a key={href} href={own(href)} aria-current={place.path === href ? 'page' : undefined}>{text}</a>)}</nav>
        <Search />
        <span class={`live${stamp === 0 || index?.error ? ' trouble' : ''}`} role="status">
          {stamp === 0 ? 'Not connected. Is the explorer still running?' : index?.error ? `Showing the last readable version: ${index.error}` : built ? 'Static build' : 'Up to date with the files'}
        </span>
      </header>
      <div class={`panes${listed ? '' : ' no-list'}${panes?.side ? '' : ' no-side'}${open ? ' open' : ''}${drawer ? ' drawer' : ''}${docsSide ? ' docs-side' : ''}`}>
        {listed && index && (
          <nav class="list" aria-label={docsSide ? 'Design docs' : 'Requirements'}>
            {docsSide ? <DocList index={index} id={doc.key} /> : <RequirementList index={index} filter={filter} setFilter={setFilter} />}
          </nav>
        )}
        <main ref={main} tabIndex={-1}>
          {loaded && 'problem' in loaded ? <div class="empty"><h1>{built ? 'Not loaded' : 'Not connected'}</h1><p>{loaded.problem.error}</p></div> : panes?.main}
          {docsSide && !wide && !panes?.open && <div class="below">{panes?.side}</div>}
        </main>
        {panes?.side && <aside ref={side} tabIndex={-1} aria-label="Details">{open && <p class="pad back"><a href={back}>Back to {panes.title}</a></p>}{(wide || panes.open) && panes.side}</aside>}
      </div>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
