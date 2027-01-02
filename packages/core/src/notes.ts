/** Format of a note file by extension; anything but `.adoc` and `.mdx` is Markdown. */
export type NoteFormat = 'md' | 'adoc' | 'mdx';
export function noteFormat(path: string): NoteFormat {
  return /\.adoc$/i.test(path) ? 'adoc' : /\.mdx$/i.test(path) ? 'mdx' : 'md';
}
