/** How long a button says that the text was copied. */
export const SHOWN_MS = 1500;

// @tg: implements:: [[openspec:explorer#Copy text]]
export async function copyText(text: string): Promise<void> {
  // Browsers offer the clipboard only on localhost and https; over the network the old way still works.
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const area = document.body.appendChild(document.createElement('textarea'));
  area.value = text;
  area.select();
  document.execCommand('copy');
  area.remove();
}

// Code blocks in text from the server come with their button; those of `Copy.svelte` handle the click themselves.
document.addEventListener('click', (e) => {
  const button = (e.target as Element).closest?.('.text .block > button.copy');
  const code = button?.parentElement?.querySelector('pre');
  if (!button || !code) return;
  void copyText(code.textContent ?? '').then(() => {
    const show = (icon: string, word: string): void => {
      button.querySelector('use')?.setAttribute('href', `#i-${icon}`);
      button.querySelector('span')!.textContent = word;
      button.setAttribute('aria-label', word);
    };
    show('check', 'Copied');
    setTimeout(() => show('copy', 'Copy'), SHOWN_MS);
  });
});
