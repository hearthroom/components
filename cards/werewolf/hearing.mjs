import { alive, rules } from './game.mjs';

// The pinned core quotes one attempt. Keep its quote intact for run().
export const ceiling = (quote) => quote.maxCharge * (1 + rules.repairs);

// hg is model-visible. Rebase on a verified snapshot to omit movement and other
// speakers' command arguments, including when the player cancels and asks again.
export async function planHearing(game, id, lie, locale = 'zh-Hant') {
  const s = game.state;
  if (
    id === 'table'
      ? s.phase !== 'table'
      : s.phase !== 'question' || !alive(s).includes(id) || !lie.trim() || lie.length > 80
  )
    throw new Error('Invalid hearing');
  if (game.log().length) {
    const saved = await game.save.checkpoint();
    const slot = game.save.slots().at(-1)?.slot;
    if (!saved.ok || !slot || !(await game.save.restore(slot))) throw new Error('Checkpoint unavailable');
    if (JSON.stringify(game.state) !== JSON.stringify(s)) throw new Error('Hearing changed');
  }
  return game.turn.plan([{ step: id, input: { lie, locale } }]);
}

// An interrupted turn belongs to the core. Resume with its original key and
// keep paid actions locked if the current conversation still needs recovery.
export function hearingSession(createGame, guild, sdk, options) {
  const game = createGame(guild, sdk, options);
  async function execute(quote) {
    if (quote?.expiresAt && Date.parse(quote.expiresAt) <= Date.now())
      return { rows: [], refused: 'EXPIRED' };
    try {
      const result = await (quote
        ? game.turn.run(quote, { maxCharge: ceiling(quote) })
        : game.turn.resume());
      if (!result && game.turn.pending()) throw new Error('Unresolved turn');
      return result;
    } catch (error) {
      if (error?.code === 'INSUFFICIENT' && !game.turn.pending())
        return { rows: [], refused: 'INSUFFICIENT' };
      throw error;
    }
  }
  return { game, execute };
}
