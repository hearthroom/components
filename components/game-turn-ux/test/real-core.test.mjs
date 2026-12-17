// game-turn-ux driven by the real official/game-core direct turn path (not a fake game).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../game-core/src/index.mjs';
import { definition, fixture, planSteps } from '../../game-core/conformance/fixture.mjs';
import { createTurnUxCore } from '../src/core.mjs';

async function run(failure) {
  const f = fixture();
  if (failure) f.sdk.context.run = async () => { throw Object.assign(new Error(failure.code), failure); };
  const game = createGame(definition(), f.sdk, { seed: 'seed' });
  await game.save.restore();
  assert.equal(game.save.startNew(), true);
  const timers = [];
  const ux = createTurnUxCore({ game, setTimer: (fn, ms) => { timers.push(ms); return timers.length; }, clearTimer: () => {} });
  const result = await ux.execute(planSteps);
  return { state: ux.getState(), result, f, timers };
}

test('a successful turn runs once with no quote or batch and returns to ready', async () => {
  const { state, result, f } = await run(null);
  assert.equal(state.status, 'ready');
  assert.deepEqual(result.rows.map((r) => r.status), ['applied']);
  assert.equal(f.calls.filter(([k]) => k === 'run').length, 1);
  assert.equal(f.calls.some(([k]) => k === 'quote' || k === 'plan' || k === 'open'), false);
});

test('platform refusals map to their statuses with nothing charged', async () => {
  for (const [code, status] of [['INSUFFICIENT', 'insufficient'], ['MODEL_UNSUPPORTED', 'tool_unsupported'], ['RATE_LIMITED', 'rate_limited']]) {
    const { state, result } = await run({ code });
    assert.equal(state.status, status, code);
    assert.deepEqual(result.rows.map((r) => [r.status, r.charged]), [['stopped', 0]], code);
  }
});

test('a rate limit with a wait time counts it down; without one it clears quietly', async () => {
  const timed = await run({ code: 'RATE_LIMITED', data: { retryAfter: 7 } });
  assert.equal(timed.state.retryAfterSec, 7);
  assert.deepEqual(timed.timers, [1000]);
  const quiet = await run({ code: 'RATE_LIMITED' });
  assert.equal(quiet.state.retryAfterSec, undefined);
  assert.deepEqual(quiet.timers, [15000]);
});

test('a network failure with an unknown outcome asks the player to check progress', async () => {
  const { state } = await run({ code: 'NETWORK' });
  assert.equal(state.status, 'needs_reconcile');
});
