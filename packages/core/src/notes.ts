/** Format of a note file by extension; anything but `.adoc` is Markdown. */
export type NoteFormat = 'md' | 'adoc';
export function noteFormat(path: string): NoteFormat {
  return /\.adoc$/i.test(path) ? 'adoc' : 'md';
}
