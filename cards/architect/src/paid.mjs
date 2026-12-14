import { architect } from './game.mjs';

// Only a fresh click can authorize opening one batch. Recovery can reconcile
// a batch with an existing id but must never be able to open another one.
const attempts = new WeakMap();
const unknown = () => ({ rows: [{ status: 'unknown', charged: null, settled: null }] });
function extend(source, method, fn) {
  return Object.create(source, { [method]: { value: fn } });
}
export function createArchitect(createGame, sdk, options) {
  let game;
  const invalidate = () => attempts.delete(game);
  for (const event of ['back', 'conversation:switch', 'dispose']) sdk.on(event, invalidate);
  const batch =
    sdk.batch &&
    extend(sdk.batch, 'open', async (request) => {
      const attempt = attempts.get(game);
      if (!attempt || attempt.started) throw Error('A fresh confirmation is required');
      attempt.started = true;
      const opened = await sdk.batch.open(request);
      attempt.batch = opened.batchId;
      if (attempt !== attempts.get(game)) {
        await sdk.batch.close(opened.batchId);
        throw Error('Conversation changed');
      }
      return opened;
    });
  const calls =
    sdk.context &&
    extend(sdk.context, 'run', async (id, vars, opts) => {
      const attempt = attempts.get(game);
      if (attempt) attempt.next = vars.next;
      const result = await sdk.context.run(id, vars, opts);
      const tool = result?.toolCall;
      // Join the player's confirmed text to the command locally. The model may
      // neither rewrite a pledge nor receive earlier drafts in the replay packet.
      if (tool?.name !== 'judge' || !tool.valid || !tool.args || typeof tool.args !== 'object') return result;
      return { ...result, toolCall: { ...tool, args: { ...tool.args, confirmed: vars.next } } };
    });
  // During reconciliation the original context operation already has an
  // idempotency key. A fresh quote would start a separate repair attempt.
  const context =
    calls &&
    extend(calls, 'quote', async (...args) => {
      if (attempts.get(game)?.recovery)
        throw Object.assign(Error('Reconciliation only'), { code: 'repair_requires_confirmation' });
      return sdk.context.quote(...args);
    });
  const bridge = Object.create(sdk, { batch: { value: batch }, context: { value: context } });
  game = createGame(architect, bridge, options);
  return game;
}

async function finish(game, result, next) {
  // When a settled invalid answer consumes too much for a repair, the original
  // v1 core stops before calling fallback. Complete that room locally only.
  const rows = result?.rows;
  if (
    ['budget_exceeded', 'repair_requires_confirmation'].includes(rows?.at(-1)?.error) &&
    rows.some((r) => r.status === 'failed') &&
    rows.every((r) => r.settled === true) &&
    game.state.phase === 'door'
  ) {
    if (game.dispatch('substitute', { confirmed: next }, { source: 'system' }).ok)
      await game.save.checkpoint();
  }
  return result;
}
export async function runDoor(game, sdk, quote, next = '', maxCharge = quote.maxCharge) {
  const attempt = { started: false };
  let stopped;
  const unsubscribe = game.on?.('turn:step', (row) => {
    if (row.status === 'stopped' && row.settled && row.charged === 0) stopped = row;
  });
  attempts.set(game, attempt);
  try {
    const result = await game.turn.run(quote, { maxCharge });
    if (attempt !== attempts.get(game)) return { abandoned: true };
    return await finish(game, result, next);
  } catch (error) {
    if (attempt !== attempts.get(game)) return { abandoned: true };
    const entry = game.turn.pending();
    if (!entry && stopped) return { refused: true, rows: [stopped] };
    if (entry?.state === 'not-sent') {
      // An open succeeded but saving its id may have failed. No context
      // request was accepted, so release any live batch before retrying.
      if (attempt.batch) await sdk.batch.close(attempt.batch);
      await game.turn.cancel();
      return unknown();
    }
    if (!attempt.started && !entry) return { saveFailed: true };
    return unknown();
  } finally {
    unsubscribe?.();
    if (attempt === attempts.get(game)) attempts.delete(game);
  }
}
export async function resumeDoor(game) {
  const entry = game.turn.pending();
  if (entry?.state === 'not-sent') {
    // A player must confirm again if no context operation was submitted.
    await game.turn.cancel();
    return game.turn.pending() ? unknown() : { refused: true };
  }
  const recovery = { started: true, recovery: true };
  attempts.set(game, recovery);
  try {
    // Even when pending() is null the core can have a denial to clean up.
    const result = await game.turn.resume();
    if (attempts.get(game) !== recovery) return { abandoned: true };
    if (!result && game.turn.pending()) return unknown();
    return finish(game, result, recovery.next);
  } finally {
    if (attempts.get(game) === recovery) attempts.delete(game);
  }
}
