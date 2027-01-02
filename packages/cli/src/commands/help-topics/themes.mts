import type { StyledText, StyleKey } from '@typedgraph/core';
import { command } from '../../cli.mjs';
import { topicContentText, type Row, type TopicContent } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';
import { themes } from '../../colors.mjs';

/** What each style key colors, by the output it is used in; typed by `StyleKey`, so a new key needs a description. */
const GENERAL = {
  location: 'a file path, or a line in a file',
  wikiLink: st`a ${st.link('[[link]]')}`,
  number: 'a number that stands out',
  instructions: 'what to do next',
  summary: 'a closing line, such as how many files were read',
  diagnosticCode: 'the code of a finding',
  success: 'something that passed',
  error: 'an error',
  warning: 'a warning',
  muted: 'something skipped or less important',
  heading: st`a heading in the output of ${st.cmd('tg trace')}`,
};
const ONTOLOGY = {
  header: st`the headings ${st.value('Types')} and ${st.value('Edge types')}`,
  subHeader: st`the labels below a type, such as ${st.value('properties:')}`,
  description: 'the description of a type, edge type, property, element or section',
  nodeTypeHeading: st`the heading ${st.value('Types')}`,
  nodeType: 'the name of a type where it is declared',
  nodeTypeRef: 'the name of a type elsewhere',
  nodeTypeAny: st`${st.value('any')} in place of a type`,
  edgeTypeHeading: st`the heading ${st.value('Edge types')}`,
  edgeHeading: st`the label ${st.value('edges:')}`,
  edgeType: 'the name of an edge type where it is declared',
  edgeTypeRef: 'the name of an edge type elsewhere',
  propertyHeading: st`the label ${st.value('properties:')}`,
  attributeHeading: st`the label ${st.value('attributes:')}`,
  propertyName: 'the name of a property',
  propertyType: 'the type of a property',
  propertyValue: 'a value of a property',
  propertyRequired: 'the mark of a required property',
  elementHeading: st`the label ${st.value('elements:')}`,
  elementName: 'the name of an element where it is declared',
  elementNameRef: 'the name of an element elsewhere',
  sectionHeading: st`the label ${st.value('sections:')}`,
  sectionPrefix: st`the ${st.value('##')} before a section`,
  sectionName: 'the heading of a section',
};
const DIFFS = {
  diffHeader: 'the lines that name the file',
  diffAdded: 'an added line',
  diffRemoved: 'a removed line',
  diffUnchanged: 'a line that stays',
  diffHunk: 'the line between two parts of a diff',
};
const HELP = {
  cliHeading: st`a heading, such as ${st.value('Options:')}`,
  cliCommand: 'a command',
  cliFlag: st`an option, such as ${st.flag('--json')}`,
  cliPlaceholder: st`a placeholder, such as ${st.placeholder('<path>')}`,
  cliDefault: 'a default value',
  cliEnum: 'a value to type as it is',
  cliTopic: 'the name of a help topic',
  cliModifier: 'the brackets around something optional',
  cliDescription: 'the description of a command, argument or option',
};
type Keys = Partial<Record<StyleKey, StyledText>>;
/** Every key, so that one without a description above does not compile. */
({ ...GENERAL, ...ONTOLOGY, ...DIFFS, ...HELP }) satisfies Record<StyleKey, StyledText>;
const SECTIONS = [['Style keys', GENERAL], ['Style keys of tg ontology', ONTOLOGY], ['Style keys of diffs', DIFFS], ['Style keys of the help', HELP]] as const;

const rows = (keys: Keys): Row[] => Object.entries(keys).map(([key, description]) => ({ label: key, pieces: [['cliEnum', key]], description: description! }));

/** What the topic says, which the website shows too. */
export const THEMES_HELP: TopicContent = {
  intro: [
    st`${st.flag('--theme')} takes the name of a theme below or the path of a theme file. The path needs a slash, as in ${st.loc('./my-theme.json')}.`,
    st`A theme file is a JSON object with ${st.value('styles')} and, if you like, ${st.value('name')} and ${st.value('description')}. In ${st.value('styles')}, each style key takes a format, another style key, whose look it then shares, or a list of these.`,
    st`A format is one of those of ${st.value('util.styleText')} in Node.js: a color such as ${st.value('red')} or ${st.value('cyanBright')}, a background such as ${st.value('bgBlue')}, ${st.value('bold')}, ${st.value('dim')}, ${st.value('italic')} or ${st.value('underline')}, and from Node.js 26.1 also ${st.value('#ff8800')}.`,
    st`Keys you leave out are plain, except that headings and diff lines follow ${st.value('header')}, ${st.value('subHeader')}, ${st.value('success')} and ${st.value('error')}.`,
  ],
  sections: [
    ['Themes', themes().map(({ key, description }): Row => ({ label: key, pieces: [['cliEnum', key]], description: description ?? '' }))],
    ...SECTIONS.map(([title, keys]): [string, Row[]] => [title, rows(keys)]),
  ],
};

/** `tg help themes`: the predefined color themes, and how to write a theme file. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const themesTopic = command({
  name: 'themes',
  aliases: ['theme'],
  summary: st`The color themes, and the format of a file for ${st.flag('--theme')}`,
  help: (fmt) =>
    topicContentText(THEMES_HELP, fmt, [
      'Example:',
      '',
      '   {',
      '     "name": "Mine",',
      '     "styles": {',
      '       "error": ["bold", "red"],',
      '       "warning": "yellow",',
      '       "wikiLink": ["underline", "cyan"],',
      '       "header": "bold",',
      '       "nodeTypeRef": "nodeType",',
      '       "nodeType": "magenta"',
      '     }',
      '   }',
    ]),
});
