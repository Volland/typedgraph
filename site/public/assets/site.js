// Theme toggle shared by every page; remembers the choice when storage is available.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem('obsigraph-theme');
    if (saved) root.dataset.theme = saved;
  } catch {
    /* storage unavailable */
  }
  // ?theme=light|dark overrides, e.g. for screenshots.
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced === 'light' || forced === 'dark') root.dataset.theme = forced;
  const button = document.querySelector('.theme-toggle');
  if (!button) return;
  const isDark = () => root.dataset.theme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const label = () => (button.textContent = isDark() ? '☀' : '☾');
  label();
  button.addEventListener('click', () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try {
      localStorage.setItem('obsigraph-theme', root.dataset.theme);
    } catch {
      /* storage unavailable */
    }
    label();
    window.dispatchEvent(new Event('obsigraph-theme'));
  });
})();

// Respect reduced motion: show the poster frame and let people press play instead of looping.
(function () {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.demo-video video').forEach(function (v) {
    v.removeAttribute('autoplay');
    v.pause();
    v.controls = true;
  });
})();

// Spec framework picker on the home page: tabs that show one framework's setup and ids.
(function () {
  const tabs = Array.from(document.querySelectorAll('[data-spec]'));
  if (!tabs.length) return;
  const pick = (tab) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
  };
  tabs.forEach(function (t, i) {
    t.tabIndex = i === 0 ? 0 : -1;
    t.addEventListener('click', function () { pick(t); });
    t.addEventListener('keydown', function (e) {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      pick(next);
      next.focus();
    });
  });
})();

// A button in the corner of each code block that copies it. Of a terminal session it copies the commands, without prompts and output.
(function () {
  if (!navigator.clipboard) return;
  const commands = (session) => {
    const copied = [];
    let command;
    for (const line of session.split('\n')) {
      if (line.startsWith('$ ')) copied.push((command = line.slice(2)));
      else if (command === undefined) continue;
      else copied[copied.length - 1] = command += '\n' + line;
      // The next line still belongs to the command after a backslash or inside quotes.
      const open = /["']/.test(command.replace(/"(?:\\[^]|[^"\\])*"|'[^']*'|\s#.*/g, ''));
      if (!open && !command.endsWith('\\')) command = undefined;
    }
    return copied.join('\n');
  };
  // Icons "copy" and "check" from Lucide, see site/src/icons/LICENSE.
  const icon = (name, shapes) => `<svg class="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
  const icons = icon('copy', '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>') + icon('check', '<path d="M20 6 9 17l-5-5"/>');
  document.querySelectorAll('pre[data-language]').forEach(function (pre) {
    let block = pre.closest('.code-file');
    if (!block) {
      // Around the block, because what is inside it scrolls with the code.
      block = document.createElement('div');
      block.className = 'code-block';
      pre.replaceWith(block);
      block.append(pre);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-code';
    button.innerHTML = icons;
    const label = (text) => {
      button.title = text;
      button.setAttribute('aria-label', text);
    };
    label('Copy code');
    let timer;
    button.addEventListener('click', async function () {
      const text = pre.textContent.replace(/\n$/, '');
      try {
        await navigator.clipboard.writeText(text.startsWith('$ ') ? commands(text) : text);
      } catch {
        // Not allowed: select the code, so that it can be copied with the keyboard.
        getSelection().selectAllChildren(pre);
        return;
      }
      button.classList.add('copied');
      label('Copied');
      clearTimeout(timer);
      timer = setTimeout(function () {
        button.classList.remove('copied');
        label('Copy code');
      }, 2000);
    });
    block.append(button);
  });
})();
