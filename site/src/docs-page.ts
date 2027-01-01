// What a documentation page does in the browser. Bundled by site/build.mjs into assets/docs.js.
import { search, type Section } from './docs-search';

/** On phones the list of pages is folded. */
const toggle = document.querySelector<HTMLButtonElement>('.docs-nav-toggle');
toggle?.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
});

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
