import { command } from '../../cli.mjs';
import { topicText, type Row, type TopicContent } from '../../cli/help.mjs';
import { DIAGNOSTICS } from '../../diagnostics.mjs';
import { st } from '../../cli/styling.mjs';

/** What the topic says, which the website shows too. */
export const DIAGNOSTICS_HELP: TopicContent = {
  intro: st`The codes of the findings tg reports, by command. ${st.cmd('tg validate')}, ${st.cmd('tg drift')} and ${st.cmd('tg review')} print the code with each finding; the other commands report it as ${st.value('kind')} in their ${st.flag('--json')} output.`,
  sections: DIAGNOSTICS.map(({ title, codes }) => [title, Object.entries(codes).map(([code, meaning]): Row => ({ label: code, pieces: [['diagnosticCode', code]], description: meaning }))]),
};

/** `tg help diagnostics`: the finding codes of every command that reports findings, each with what it means. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const diagnosticsTopic = command({
  name: 'diagnostics',
  aliases: ['diagnostic'],
  summary: st`Finding codes of ${st.cmd('tg check')}, ${st.cmd('tg validate')} and the other checks`,
  help: (fmt) => topicText(DIAGNOSTICS_HELP.intro, DIAGNOSTICS_HELP.sections, fmt),
});
