// What a documentation page does in the browser. Bundled by site/build.mjs into assets/docs.js.
import { search, type Section } from './docs-search';

/** On phones the list of pages is folded. */
const toggle = document.querySelector<HTMLButtonElement>('.docs-nav-toggle');
toggle?.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  markSection(); // the bar has no place while the list is folded
});

/** An arrow beside a page folds its sub-pages. */
for (const arrow of document.querySelectorAll<HTMLButtonElement>('.docs-pages .page button')) {
  arrow.addEventListener('click', () => {
    const open = arrow.getAttribute('aria-expanded') !== 'true';
    arrow.setAttribute('aria-expanded', String(open));
    document.getElementById(arrow.getAttribute('aria-controls')!)!.hidden = !open;
    markSection(); // pages below move, and with them the bar
  });
}

/** The search field: results while typing, arrow keys, Enter and Esc, and `/` to get there. */
const input = document.querySelector<HTMLInputElement>('.docs-search input');
if (input) {
  const panel = document.querySelector<HTMLElement>('.docs-results')!;
  const list = panel.querySelector<HTMLElement>('[role="listbox"]')!;
  const status = panel.querySelector<HTMLElement>('[role="status"]')!;
  const address = new URL(input.dataset.index!, location.href);
  let sections: Promise<Section[]> | undefined;
  let selected = 0;

  const load = () =>
    (sections ??= fetch(address.href)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Section[]>;
      })
      .catch((error: unknown) => {
        sections = undefined; // the next key tries again
        throw error;
      }));
  const options = () => [...list.children] as HTMLAnchorElement[];
  const show = (open: boolean) => {
    panel.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (!open) input.removeAttribute('aria-activedescendant');
  };
  const select = (index: number) => {
    const all = options();
    if (!all.length) return input.removeAttribute('aria-activedescendant');
    selected = (index + all.length) % all.length;
    all.forEach((option, i) => option.setAttribute('aria-selected', String(i === selected)));
    input.setAttribute('aria-activedescendant', all[selected]!.id);
    all[selected]!.scrollIntoView?.({ block: 'nearest' });
  };
  const line = (...parts: (string | Node)[]) => {
    const span = document.createElement('span');
    span.append(...parts);
    return span;
  };
  const bold = (tag: 'strong' | 'mark', text: string) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };

  const update = async () => {
    const query = input.value;
    if (!query.trim()) return show(false);
    let all: Section[];
    try {
      all = await load();
    } catch {
      list.replaceChildren();
      status.replaceChildren('The search could not be loaded. Check your connection and type again.');
      return show(true);
    }
    if (query !== input.value) return; // typed on while the index was loading
    const hits = search(all, query);
    list.replaceChildren(
      ...hits.map((hit, i) => {
        const option = document.createElement('a');
        option.id = `docs-result-${i}`;
        option.href = new URL(`../${hit.href}`, address).href;
        option.setAttribute('role', 'option');
        option.tabIndex = -1;
        option.append(bold('strong', hit.title), line(hit.page), line(...hit.excerpt.map((piece) => (piece.match ? bold('mark', piece.text) : piece.text))));
        option.addEventListener('click', () => show(false));
        return option;
      }),
    );
    if (hits.length) status.replaceChildren(bold('strong', '↑'), ' ', bold('strong', '↓'), ' to move · ', bold('strong', 'Enter'), ' to open · ', bold('strong', 'Esc'), ' to close');
    else status.replaceChildren('No section matches. Try a command or a type name.');
    show(true);
    select(0);
  };

  input.addEventListener('focus', () => {
    load().catch(() => undefined);
    void update();
  });
  input.addEventListener('input', () => void update());
  input.addEventListener('keydown', (event) => {
    if (panel.hidden || event.isComposing) return;
    if (event.key === 'ArrowDown') select(selected + 1);
    else if (event.key === 'ArrowUp') select(selected - 1);
    else if (event.key === 'Enter') options()[selected]?.click();
    else if (event.key === 'Escape') show(false);
    else return;
    event.preventDefault();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target as Element).closest('.docs-search')) show(false);
  });
  input.addEventListener('blur', (event) => {
    if (event.relatedTarget && !panel.contains(event.relatedTarget as Node)) show(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    input.focus();
    input.select();
  });
}

/** Mark the section being read in the sidebar and in the phone's list of sections. */
const contents = document.querySelector<HTMLElement>('.docs-contents');
const pages = document.querySelector<HTMLElement>('.docs-pages');
const marks = [...document.querySelectorAll<HTMLAnchorElement>('.docs-pages a.section, .docs-contents a')].map((link) => ({ link, anchor: decodeURIComponent(link.hash.slice(1)) }));
const anchors = [...new Set(marks.map(({ anchor }) => anchor).filter(Boolean))];
const label = contents?.querySelector<HTMLElement>('.label');
const lines = [...(contents?.querySelectorAll<HTMLElement>('.lines i') ?? [])];
let reading: number | undefined;
/** The button names the section being read, or the page without one. Its two texts lie on top of each other: one fades in while the other fades out, and the width follows. */
const nameSection = (section: string | undefined) => {
  const name = section ?? 'On this page';
  let shown = label!.querySelector<HTMLElement>('span:not([aria-hidden])')!;
  if (shown.textContent !== name) {
    const next = label!.querySelector<HTMLElement>('span[aria-hidden]')!;
    next.querySelector('bdi')!.textContent = name;
    next.classList.toggle('page', section === undefined);
    next.removeAttribute('aria-hidden');
    shown.setAttribute('aria-hidden', 'true');
    shown = next;
  }
  const width = Math.ceil(shown.getBoundingClientRect().width);
  label!.style.width = width ? `${width}px` : ''; // no width while a wide screen hides the button
};
/** The lines beside the name move up or down by one when another section is being read. The one that leaves comes back at the other end. */
const moveLines = (section: number) => {
  const step = reading === undefined ? 0 : Math.sign(section - reading);
  reading = section;
  if (step) for (const line of lines) line.dataset.place = String(((Number(line.dataset.place) - step + 7) % 5) - 2);
};
/** Pinned, the button stays in view while scrolling. Unpinned it stays in its place above the title, except while its list is open. */
const PIN = 'typedgraph-docs-contents';
let pinned = true;
try {
  pinned = localStorage.getItem(PIN) !== 'unpinned';
} catch {
  /* storage unavailable */
}
const placeButton = () => {
  if (!contents) return;
  contents.classList.toggle('unpinned', !pinned && contents.querySelector('nav')!.hasAttribute('hidden'));
  contents.querySelector('.pin')!.setAttribute('aria-pressed', String(pinned));
  // Its shadow is stronger while it floats over the text.
  const { position, top } = getComputedStyle(contents);
  contents.classList.toggle('floating', position === 'sticky' && contents.getBoundingClientRect().top <= parseFloat(top) + 0.5);
};
const markSection = () => {
  // The last heading above the upper part of the screen. Before the first one, it is the page itself, whose anchor is empty.
  const current = anchors.filter((anchor) => (document.getElementById(anchor)?.getBoundingClientRect().top ?? Infinity) < 160).at(-1) ?? '';
  for (const { link, anchor } of marks) {
    if (anchor === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  if (label) nameSection(contents!.querySelector('a.section[aria-current]')?.textContent ?? undefined);
  moveLines(anchors.indexOf(current));
  placeButton();
  // The bar in both lists, on the line left of the sections and 6px shorter than the link at both ends. Above the first section it fades out where it is.
  for (const list of [pages, contents?.querySelector('nav')]) {
    const link = list?.querySelector<HTMLElement>('a.section[aria-current]');
    list?.classList.toggle('in-section', !!link);
    if (!link) continue;
    list!.style.setProperty('--section-left', `${link.offsetLeft - 2}px`);
    list!.style.setProperty('--section-top', `${link.offsetTop + 6}px`);
    list!.style.setProperty('--section-height', `${link.offsetHeight - 12}px`);
  }
};
if (marks.length) {
  let waiting = false;
  document.addEventListener(
    'scroll',
    () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        markSection();
      });
    },
    { passive: true },
  );
  addEventListener('resize', markSection);
  void document.fonts?.ready.then(markSection);
  markSection();
}

/** On phones a button beside the page opens the list of its sections. */
if (contents) {
  const button = contents.querySelector('button')!;
  const list = contents.querySelector('nav')!;
  const show = (open: boolean) => {
    list.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    markSection();
  };
  button.addEventListener('click', () => show(!button.matches('[aria-expanded="true"]')));
  list.querySelector('.pin')!.addEventListener('click', () => {
    pinned = !pinned;
    try {
      if (pinned) localStorage.removeItem(PIN);
      else localStorage.setItem(PIN, 'unpinned');
    } catch {
      /* storage unavailable */
    }
    placeButton();
  });
  for (const link of list.querySelectorAll('a')) link.addEventListener('click', () => show(false));
  document.addEventListener('pointerdown', (event) => {
    if (!contents.contains(event.target as Node)) show(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || list.hidden) return;
    show(false);
    button.focus({ preventScroll: true }); // an unpinned button is back above the title
  });
}

/** An option or argument in a usage line leads to its row in the tables below, which lights up for a moment. Under the mouse it also marks its name there. */
// @tg: implements:: [[openspec:website#Command help from the command line]] {confidence: partial, note: "click and hover; site/src/cli-help.ts makes the help"}
let lit: { row: HTMLElement; timer: number } | undefined;
for (const link of document.querySelectorAll<HTMLAnchorElement>('.command-help pre a')) {
  const row = document.getElementById(decodeURIComponent(link.hash.slice(1)));
  const name = row?.querySelector('td code');
  link.addEventListener('mouseenter', () => name?.classList.add('pointed'));
  link.addEventListener('mouseleave', () => name?.classList.remove('pointed'));
  link.addEventListener('click', (event) => {
    if (!row || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    row.scrollIntoView?.({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    row.tabIndex = -1;
    row.focus({ preventScroll: true }); // Tab goes on from there, as after any link within a page
    if (lit) {
      clearTimeout(lit.timer);
      lit.row.classList.remove('hit');
    }
    row.classList.add('hit');
    lit = { row, timer: window.setTimeout(() => row.classList.remove('hit'), 1500) };
  });
}
