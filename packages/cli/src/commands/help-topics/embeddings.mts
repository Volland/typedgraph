import { DEFAULT_MIN_SIMILARITY, type StyledText } from '@typedgraph/core';
import { command } from '../../cli.mjs';
import { topicText, type Row } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';

/** What each environment variable of `embed.mts` does. */
const VARIABLES: Record<string, StyledText> = {
  TG_EMBED_PROVIDER: st`${st.value('ollama')}, ${st.value('openai')} (any endpoint with that API) or ${st.value('none')} (default: ${st.default('openai')} when a key is set, else ${st.default('none')})`,
  TG_EMBED_KEY: st`The API key. ${st.value('TG_EMBED_KEY_FILE')} names a file that holds it, ${st.value('TG_EMBED_KEY_HELPER')} a command that prints it. ${st.value('LAT_LLM_KEY')}, ${st.value('LAT_LLM_KEY_FILE')} and ${st.value('LAT_LLM_KEY_HELPER')} work too.`,
  TG_EMBED_URL: st`The endpoint (default: ${st.default('http://localhost:11434')} for Ollama, else ${st.default('https://api.openai.com/v1')}, or the Vercel AI Gateway for a key that starts with ${st.value('vck_')})`,
  TG_EMBED_MODEL: st`The model (default: ${st.default('nomic-embed-text')} for Ollama, else ${st.default('text-embedding-3-small')})`,
  TG_SEARCH_MIN_SIMILARITY: st`The lowest similarity, from ${st.value('-1')} to ${st.value('1')}, that counts as a match (default: ${st.default('0.55')} for Ollama, else ${st.default(String(DEFAULT_MIN_SIMILARITY))})`,
};

/** `tg help embeddings`: the environment variables that let `tg search` rank by meaning. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const embeddingsTopic = command({
  name: 'embeddings',
  aliases: ['environment'],
  summary: st`Environment variables that let ${st.cmd('tg search')} rank by meaning`,
  help: (fmt) => {
    const rows = Object.entries(VARIABLES).map(([name, meaning]): Row => ({ label: name, pieces: [['cliEnum', name]], description: meaning }));
    return topicText(
      st`${st.cmd('tg search')} ranks by words alone, without the network, until one of these environment variables sets up an embedding provider. It then sends the text of every section, and each query, to that provider, and keeps the vectors in ${st.loc('.tg/')}. ${st.flag('--lexical')} leaves the provider out of one search. When the provider fails, the search says so and ranks by words.`,
      [['Variables', rows]],
      fmt,
    );
  },
});
