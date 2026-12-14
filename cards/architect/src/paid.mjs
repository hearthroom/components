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
  const context =
    sdk.context &&
    extend(sdk.context, 'run', async (id, vars, opts) => {
      const result = await sdk.context.run(id, vars, opts);
      const tool = result?.toolCall;
      // Join the player's confirmed text to the command locally. The model may
      // neither rewrite a pledge nor receive earlier drafts in the replay packet.
      if (tool?.name !== 'judge' || !tool.valid || !tool.args || typeof tool.args !== 'object') return result;
      return { ...result, toolCall: { ...tool, args: { ...tool.args, confirmed: vars.next } } };
    });
  const bridge = Object.create(sdk, { batch: { value: batch }, context: { value: context } });
  game = createGame(architect, bridge, options);
  return game;
}

function pending(sdk) {
  const entry = sdk?.save?.get('hg-pending');
  return entry?.game === architect.id && entry.version === 1 ? entry : null;
}
const unopened = (entry) => entry && entry.batch === null && !entry.inFlight;
async function discard(game, sdk) {
  await game.turn.cancel();
  if (unopened(pending(sdk))) throw Error('Could not clear the unopened batch');
  return { refused: true };
}
async function finish(game, result, next) {
  // When a settled invalid answer consumes too much for a repair, the original
  // v1 core stops before calling fallback. Complete that room locally only.
  const rows = result?.rows;
  if (
    rows?.at(-1)?.error === 'budget_exceeded' &&
    rows.some((r) => r.status === 'failed') &&
    rows.every((r) => r.settled === true) &&
    game.state.phase === 'door'
  ) {
    if (game.dispatch('substitute', { confirmed: next }, { source: 'system' }).ok)
      await game.save.checkpoint();
  }
  return result;
}
export async function runDoor(game, sdk, quote, next = '') {
  const attempt = { started: false };
  attempts.set(game, attempt);
  try {
    const result = await game.turn.run(quote, { maxCharge: quote.maxCharge });
    if (attempt !== attempts.get(game)) return { abandoned: true };
    return await finish(game, result, next);
  } catch (error) {
    if (attempt !== attempts.get(game)) return { abandoned: true };
    const entry = pending(sdk);
    if (unopened(entry)) {
      if (attempt.batch) await sdk.batch.close(attempt.batch);
      await discard(game, sdk);
      if (!attempt.batch && error.code === 'INSUFFICIENT') return { refused: true };
      return unknown();
    }
    // Newer cores remove the journal before rethrowing the refusal.
    if (!entry && attempt.started && !attempt.batch && error.code === 'INSUFFICIENT')
      return { refused: true };
    if (!attempt.started && !entry) return { saveFailed: true };
    return unknown();
  } finally {
    if (attempt === attempts.get(game)) attempts.delete(game);
  }
}
export async function resumeDoor(game, sdk) {
  const entry = pending(sdk);
  if (unopened(entry)) return discard(game, sdk);
  if (!entry) return null;
  return finish(game, await game.turn.resume(), entry.steps[0]?.input?.next || '');
}
