import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { MarkdownFile, Place as CodePlace, Problem, RequirementItem, SectionLink, Source, SourceLine, WordUse } from '../types.js';
import { useApi } from './api.js';
import { usePlace, withParams } from './router.js';
import { docHref, ownLinks, requirementHref } from './site.js';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const complete = (r: RequirementItem): boolean => r.code && r.tested;
export const stateText = (r: RequirementItem): string => (complete(r) ? 'Code and tests linked' : r.code ? 'Not every scenario has a test' : r.tested ? 'No code linked' : 'No code linked, not every scenario has a test');

/** Filled when complete, an open ring for a gap, a square for a pending requirement. */
export function Mark({ item }: { item: RequirementItem }) {
  const text = `${item.change ? `Pending in ${item.change}. ` : ''}${stateText(item)}`;
  return (
    <svg class={`mark ${complete(item) ? 'ok' : 'gap'}`} role="img" aria-label={text} width="12" height="12" viewBox="0 0 12 12">
      <title>{text}</title>
      {item.change ? <rect x="2" y="2" width="8" height="8" /> : <circle cx="6" cy="6" r="4.5" />}
    </svg>
  );
}

/** Text rendered by the server. Its word links open the word beside the page that is shown. */
export function Html({ html, tag: Tag = 'div', class: cls }: { html: string; tag?: 'div' | 'span'; class?: string }) {
  const place = usePlace();
  const word = place.params.get('word');
  const base = withParams(place, { src: null, word: '' }).replace(/&/g, '&amp;');
  const linked = ownLinks(html).replace(/href="#word:([^"]*)"/g, (_, name: string) => `href="${base}${name}"${word !== null && decodeURIComponent(name) === word ? ' aria-current="true"' : ''}`);
  return <Tag class={cls} dangerouslySetInnerHTML={{ __html: linked }} />;
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [done, set] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => set(false), 2000);
    return () => clearTimeout(t);
  }, [done]);
  const copy = async (): Promise<void> => {
    // Browsers offer the clipboard only on localhost and https; over the network the old way still works.
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    else {
      const area = document.body.appendChild(document.createElement('textarea'));
      area.value = text;
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    set(true);
  };
  return <button type="button" class="button" onClick={() => void copy()}><span aria-live="polite">{done ? 'Copied' : label}</span></button>;
}

export function Trouble({ problem, href }: { problem: Problem; href: (id: string) => string }) {
  return (
    <div class="empty">
      <h1>Not found</h1>
      <p>{problem.error}</p>
      {problem.suggestion && <p>The closest match is <a href={href(problem.suggestion.id)}>{problem.suggestion.title}</a>.</p>}
    </div>
  );
}

export function Switch<T extends string>({ label, options, value, pick }: { label: string; options: [T, string][]; value: T; pick: (v: T) => void }) {
  return (
    <div class="switch" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => pick(v)}>{text}</button>)}
    </div>
  );
}

/** A code or test place that opens beside the page. */
export function PlaceCard({ place: p, selected }: { place: CodePlace; selected: string | null }) {
  const place = usePlace();
  const at = `${p.file}:${p.line}`;
  return (
    <a class="card" href={withParams(place, { src: at, word: null })} aria-current={selected === at ? 'true' : undefined}>
      {p.test ? <strong>{p.title}</strong> : <code class="name">{p.title}</code>}
      <code class="muted">{at}</code>
    </a>
  );
}

export const SectionItem = ({ s }: { s: SectionLink }) => (
  <li><a href={docHref(s.id)}>{s.title}</a><span class="muted">{s.file}</span></li>
);

function Lines({ lines, marked, label, prose, whole, scrollTo }: { lines: SourceLine[]; marked: (line: number) => boolean; label: string; prose: boolean; whole?: boolean; scrollTo: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollTo) box.current?.querySelector('.marked')?.scrollIntoView({ block: whole ? 'start' : 'center' });
  }, [scrollTo]);
  return (
    <div class={`lines${prose ? ' prose' : ''}${whole ? ' whole' : ''}`} ref={box} tabIndex={0} role="region" aria-label={label}>
      <div>{lines.map((l) => <div key={l.line} class={marked(l.line) ? 'line marked' : 'line'}><span class="no">{l.line}</span><Html class="text" tag="span" html={l.html || ' '} /></div>)}</div>
    </div>
  );
}

/** A Markdown file as written, at the part that is shown. */
export function MarkdownView({ file, line }: { file: string; line: number }) {
  const r = useApi<MarkdownFile>(`/api/markdown?at=${encodeURIComponent(`${file}:${line}`)}`);
  if (!r) return null;
  if ('problem' in r) return <p>{r.problem.error}</p>;
  return <Lines lines={r.data.lines} marked={(l) => l >= r.data.from && l <= r.data.to} label={`${file} as Markdown`} prose whole scrollTo={`${file}:${line}`} />;
}

const KIND_HREF = { requirement: requirementHref, scenario: requirementHref, section: docHref };

/** The source at a place with what else is linked there. */
export function SourceView({ at, relation, page, from }: { at: string; relation?: string; page?: boolean; /** Id of what is shown beside it, which needs no link. */ from?: string }) {
  const [whole, setWhole] = useState(false);
  useEffect(() => setWhole(false), [at]);
  const r = useApi<Source>(`/api/source?at=${encodeURIComponent(at)}${whole ? '&whole=1' : ''}`);
  if (!r) return null;
  if ('problem' in r) return <div class="pad"><h2>Source not shown</h2><p>{r.problem.error}</p></div>;
  const s = r.data;
  const path = `${s.file}:${s.line}`;
  const links = s.links.filter((l) => !from || (l.id !== from && !l.id.startsWith(`${from}#`)));
  const Heading = page ? 'h1' : 'h2';
  return (
    <>
      <div class="pad">
        {relation && <p class="muted">{relation}</p>}
        <Heading>{s.title}</Heading>
        <code class="muted">{path}</code>
        <div class="buttons">
          <Copy text={path} label="Copy path" />
          {(s.more || whole) && <button type="button" class="button" onClick={() => setWhole(!whole)}>{whole ? 'Show less' : 'Show whole file'}</button>}
        </div>
      </div>
      <Lines lines={s.lines} marked={(l) => s.marked.includes(l)} label={`Source of ${s.file}`} prose={s.prose} scrollTo={`${at} ${whole}`} />
      {links.length > 0 && (
        <div class="pad">
          <h3>{whole ? 'Linked from this file' : 'Also linked from here'}</h3>
          <ul class="links">
            {links.map((l) => <li key={l.id}><span class="muted relation">{l.type}</span> <a href={KIND_HREF[l.kind](l.id)}>{l.title}</a><span class="muted">{l.context}</span></li>)}
          </ul>
        </div>
      )}
    </>
  );
}

const FEW = 8;

function Some({ title, children }: { title: string; children: ComponentChildren[] }) {
  const [all, show] = useState(false);
  if (!children.length) return null;
  return (
    <div class="pad part">
      <h3>{title}</h3>
      <ul class="links">{all ? children : children.slice(0, FEW)}</ul>
      {children.length > FEW && <button type="button" class="button" onClick={() => show(!all)}>{all ? 'Show fewer' : `Show all ${children.length}`}</button>}
    </div>
  );
}

/** Where a word is explained and used. */
export function WordView({ word }: { word: string }) {
  const r = useApi<WordUse>(`/api/word?word=${encodeURIComponent(word)}`);
  if (!r) return null;
  if ('problem' in r) return <div class="pad"><p>{r.problem.error}</p></div>;
  const w = r.data;
  return (
    <div key={w.word}>
      <div class="pad">
        <p class="muted">A word this project uses</p>
        <h2>{w.word}</h2>
        {w.explained && <><p>{w.explained.summary}</p><p><a href={docHref(w.explained.id)}>{[...w.explained.path, w.explained.title].join(' / ')}</a></p></>}
      </div>
      <Some title="Sections about it">{w.titled.map((s) => <SectionItem key={s.id} s={s} />)}</Some>
      <Some title={`Used in ${plural(w.requirements.length, 'requirement')}`}>
        {w.requirements.map((q) => <li key={q.id}><a href={requirementHref(q.id, q.change)}>{q.name}</a><span class="muted">{q.capability}{q.change && `, pending in ${q.change}`}</span></li>)}
      </Some>
      <Some title={`Used in ${plural(w.sections.length, 'other section')}`}>{w.sections.map((s) => <SectionItem key={s.id} s={s} />)}</Some>
    </div>
  );
}
