import { alive } from './game.mjs';

// hg is model-visible. Rebase on a verified snapshot to omit movement and other
// speakers' command arguments, including when the player cancels and asks again.
export async function planHearing(game, id, lie) {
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
  return game.turn.plan([{ step: id, input: { lie } }]);
}

// Only a fresh confirmation may open a new batch. A restored in-flight context
// uses its existing batch and idempotency key. Keep its journal intact.
export function hearingSession(createGame, guild, sdk, options) {
  let confirmed = false;
  const batch = Object.create(sdk.batch || null);
  Object.defineProperty(batch, 'open', {
    value: async (request) => {
      if (!confirmed) throw Object.assign(new Error('Confirm a fresh quote'), { code: 'RECONFIRM' });
      confirmed = false;
      return sdk.batch.open(request);
    },
  });
  const guarded = Object.create(sdk);
  if (sdk.batch) Object.defineProperty(guarded, 'batch', { value: batch });
  const game = createGame(guild, guarded, options);
  async function execute(quote) {
    try {
      confirmed = !!quote;
      return await (quote ? game.turn.run(quote, { maxCharge: quote.maxCharge }) : game.turn.resume());
    } catch (error) {
      if (!['INSUFFICIENT', 'RECONFIRM'].includes(error?.code)) throw error;
      await game.turn.cancel({ discardPending: true });
      return { rows: [], refused: error.code };
    } finally {
      confirmed = false;
    }
  }
  return { game, execute };
}
