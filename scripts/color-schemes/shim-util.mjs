export * from 'node:util';
// Tags each styled run with the style names it was given: \x01names\x02text\x03.
export const styleText = (styles, text) => `\x01${[].concat(styles).join(' ')}\x02${text}\x03`;
