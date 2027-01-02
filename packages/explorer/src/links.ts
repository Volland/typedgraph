/** Addresses of the pages, built from `tg` ids; shared by the server's rendered text and the browser app. */
const q = (params: Record<string, string | null | undefined>): string =>
  Object.entries(params)
    .filter((e): e is [string, string] => !!e[1])
    // Slashes, colons and spaces stay readable in the address bar.
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%20/g, '+')}`)
    .join('&');

const page = (path: string, params: Record<string, string | null | undefined>): string => {
  const s = q(params);
  return s ? `${path}?${s}` : path;
};

export const requirementHref = (id: string, change: string | null = null): string => page('/requirements', { id, change });
/** A capability has the address of its requirements, without one of them. */
export const capabilityId = (name: string): string => `openspec:${name}`;
/** The capability that an id names; null for the id of a requirement or scenario. */
export const capabilityOf = (id: string): string | null => (id && !id.includes('#') ? id.replace(/^openspec:/i, '') : null);
/** `at` is the id of an element in the section. */
export const docHref = (id: string, at: string | null = null): string => page('/docs', { id, at });
export const sourceHref = (file: string, line?: number | null): string => page('/source', { at: line ? `${file}:${line}` : file });

/** The address that opens a file in an editor: an `editorUrl` with its variables filled in. */
export function editHref(url: string, file: string, line: number): string {
  const values: Record<string, string> = { relativeFile: file.split('/').map(encodeURIComponent).join('/'), lineNumber: String(line), columnNumber: '1' };
  return url.replace(/\$\{(\w+)\}/g, (all, name: string) => values[name] ?? all);
}

/** Split `path:line`. */
export function parseAt(at: string): { file: string; line: number | null } {
  const m = /^(.*):(\d+)$/.exec(at);
  return m ? { file: m[1]!, line: Number(m[2]) } : { file: at, line: null };
}

/** What a file is, in a word or two. */
export const kindOfPath = (file: string): string => (/\.(md|adoc|txt)$/i.test(file) ? 'Document' : 'File');
