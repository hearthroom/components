import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, hashState } from '../../components/game-core/src/index.mjs';
import { harbor } from '../../components/template-harbor/src/harbor.mjs';
import { SEED, LOG, drive } from './harbor-log.mjs';
import expected from './harbor-expected.json' with { type: 'json' };

const sdk = { on() {} };

test('the harbor log replays to the pinned hash in Node', async () => {
  const game = createGame(harbor, sdk, { seed: SEED });
  const outcomes = drive((name, args, source) => game.dispatch(name, args, { source }));
  assert.deepEqual(outcomes, expected.outcomes);
  assert.equal(await hashState(game.state), expected.hash);
  // Replaying the adopted rows from the initial state reaches the same state.
  assert.equal(await hashState(game.replay(game.log())), expected.hash);
  assert.equal(game.log().length, outcomes.filter((o) => o === 'ok').length);
  assert.equal(LOG.length, expected.outcomes.length);
});
