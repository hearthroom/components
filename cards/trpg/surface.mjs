import { readFileSync } from 'node:fs';
import { createGame } from '../../components/game-core/dist/index.mjs';
import { definition, sealSchema } from './game.mjs';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)));
export async function surface(locale = 'zh-Hant') {
  const preset = read('./contexts/host.preset.json');
  const tools = read('./card.json').tools;
  let input;
  const g = createGame(
    definition(locale),
    {
      capabilities: () => ({ contexts: true }),
      save: { keys: () => [] },
      batch: {},
      context: {
        quoteMany: async ([request]) => {
          input = request.vars;
          return [{ ok: false }];
        },
      },
    },
    { seed: 'example' },
  );
  g.dispatch('move', { to: 21 });
  await g.turn.plan([{ step: 'declare', input: '我向骷髏推銷生骨鈣片' }]);
  const prompts = preset.st.prompt_order[0].order
    .filter((o) => o.enabled)
    .map((o) => preset.st.prompts.find((p) => p.identifier === o.identifier));
  const parts = prompts
    .filter((p) => !p.marker)
    .map((p) => [p.role, p.content.replace('{{lastUserMessage}}', JSON.stringify(input))]);
  parts.push(['tools', JSON.stringify(tools)]);
  const lines = parts.flatMap(([, v]) => v.split(/[。！？\n]/)).filter((v) => v.length >= 18);
  return {
    parts,
    duplicates: lines.filter((v, i) => lines.indexOf(v) !== i),
    schema: tools[0].schema,
    sealSchema,
    input,
  };
}
