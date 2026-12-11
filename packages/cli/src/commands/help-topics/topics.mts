import { command, helpTopics } from '../../cli.mjs';
import { topicHint, topicRows, topicText, TOPICS_HEADING } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';

/** `tg help topics`: the additional help topics, each with its summary. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const topicsTopic = command({
  name: 'topics',
  summary: 'All additional help topics',
  help: (fmt) => topicText(st`Help topics explain what spans more than one command. Show one with ${st.cmd('tg help')} ${st.placeholder('<topic>')}.`, [[TOPICS_HEADING, topicRows(helpTopics())]], fmt, [topicHint(fmt)]),
});
