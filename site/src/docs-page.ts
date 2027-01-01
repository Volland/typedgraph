// What a documentation page does in the browser. Bundled by site/build.mjs into assets/docs.js.

/** On phones the list of pages is folded. */
const toggle = document.querySelector<HTMLButtonElement>('.docs-nav-toggle');
toggle?.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
});
