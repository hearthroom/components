import { alive } from './game.mjs';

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

// Only a fresh confirmation may open a new batch. A restored in-flight context
// uses its existing batch and idempotency key. Keep its journal intact.
export function hearingSession(createGame, guild, sdk, options) {
  let confirmed = false;
  let denied = false,
    unknownOpen = false;
  const batch = Object.create(sdk.batch || null);
  Object.defineProperty(batch, 'open', {
    value: async (request) => {
      if (!confirmed) throw Object.assign(new Error('Confirm a fresh quote'), { code: 'RECONFIRM' });
      confirmed = false;
      try {
        return await sdk.batch.open(request);
      } catch (error) {
        denied = error?.code === 'INSUFFICIENT';
        throw error;
      }
    },
  });
  const guarded = Object.create(sdk);
  if (sdk.batch) Object.defineProperty(guarded, 'batch', { value: batch });
  const game = createGame(guild, guarded, options);
  // Read the pinned core's journal only to distinguish "no work" from a
  // failed reconciliation. Never write the journal outside the core.
  const pending = () => (game.capabilities.saves ? sdk.save.get('hg-pending') : null);
  async function dismissOpen() {
    const task = pending();
    if (!unknownOpen || !task || task.game !== guild.id || task.batch || task.inFlight || task.offset !== 0)
      throw new Error('Unresolved turn');
    await game.turn.cancel({ discardPending: true });
    if (pending()) throw new Error('Unresolved turn');
    unknownOpen = false;
  }
  async function execute(quote) {
    if (quote?.expiresAt && Date.parse(quote.expiresAt) <= Date.now()) {
      return { rows: [], refused: 'EXPIRED' };
    }
    denied = false;
    unknownOpen = false;
    try {
      confirmed = !!quote;
      const result = await (quote
        ? game.turn.run(quote, { maxCharge: quote.maxCharge })
        : game.turn.resume());
      if (!result && pending()) throw new Error('Unresolved turn');
      return result;
    } catch (error) {
      if (error?.code === 'RECONFIRM') {
        unknownOpen = true;
        return { unconfirmedOpen: true };
      }
      if (!denied) throw error;
      await game.turn.cancel({ discardPending: true });
      if (pending()) throw new Error('Unresolved turn');
      return { rows: [], refused: 'INSUFFICIENT' };
    } finally {
      confirmed = false;
    }
  }
  return { game, execute, dismissOpen };
}
