/**
 * Messages whose names are marked, so a terminal can color them while `message` stays plain text.
 *
 * A finding keeps its `message` string for JSON, SARIF and every reader that does not care; builders that
 * know what a word is (an edge type, a node type, a property, a value, a path) also give `messageParts`,
 * the same text split into plain runs and marked names. Joining the parts' text always gives `message`.
 */

/** What a marked part of a message names. */
export type MessageRole = 'edge' | 'type' | 'property' | 'value' | 'path' | 'element' | 'section';

/** A plain run of text, or a marked name. */
export type MessagePart = string | { role: MessageRole; text: string };

/** A message as plain text plus its parts. */
export interface Message {
  text: string;
  parts: MessagePart[];
}

type Piece = string | number | MessagePart | Message | readonly (MessagePart | Message)[];

const isMessage = (v: unknown): v is Message => typeof v === 'object' && v !== null && 'parts' in v && 'text' in v;

/**
 * Build a message from a template: interpolate plain values as text, marked parts (from `edgeName`,
 * `typeName`, ...), other messages and lists of either. Adjacent plain runs are merged.
 */
export function msg(strings: TemplateStringsArray, ...values: Piece[]): Message {
  const parts: MessagePart[] = [];
  const add = (p: MessagePart) => {
    if (typeof p !== 'string') parts.push(p);
    else if (p) {
      const last = parts[parts.length - 1];
      if (typeof last === 'string') parts[parts.length - 1] = last + p;
      else parts.push(p);
    }
  };
  const addAny = (v: Piece) => {
    if (typeof v === 'number') add(String(v));
    else if (Array.isArray(v)) for (const x of v as readonly (MessagePart | Message)[]) addAny(x);
    else if (isMessage(v)) for (const p of v.parts) add(p);
    else add(v as MessagePart);
  };
  strings.forEach((s, i) => {
    add(s);
    if (i < values.length) addAny(values[i]!);
  });
  return { text: messageText(parts), parts };
}

/** The plain text of message parts. */
export const messageText = (parts: readonly MessagePart[]): string => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');

const mark = (role: MessageRole) => (text: string): MessagePart => ({ role, text });
export const edgeName = mark('edge');
export const typeName = mark('type');
export const propertyName = mark('property');
export const propertyValue = mark('value');
export const pathName = mark('path');
export const elementName = mark('element');
export const sectionName = mark('section');

/** Items (marked parts or whole messages) joined by a separator, for interpolation into `msg`. */
export function joinParts(items: readonly (MessagePart | Message)[], separator = ', '): (MessagePart | Message)[] {
  return items.flatMap((x, i) => (i ? [separator, x] : [x]));
}

/** A plain string as a message, for places that take either. */
export const asMessage = (m: string | Message): Message => (typeof m === 'string' ? { text: m, parts: [m] } : m);
