import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../../components/game-core/dist/index.mjs';
import { rooms, compile, solve, actions, orient } from '../src/room.mjs';
import { architect, defaults } from '../src/game.mjs';
const make = () => createGame(architect, {}, { seed: 'proof' });
function dispatch(g, n, args = {}, source = 'player') {
  const result = g.dispatch(n, args, { source });
  assert.ok(result.ok, result.error);
}
function clear(g) {
  const path = solve(compile(g.state.blocks));
  for (const d of path) {
    const action = actions.find((a) => -orient(g.state.basis, a)[1] === d);
    dispatch(g, 'tilt', { action, dt: 800 });
  }
  assert.equal(g.state.phase, 'door');
}
test('four doors, promises, evidence, prewritten reactions, results and replay', () => {
  const g = make();
  for (let i = 0; i < 4; i++) {
    assert.equal(g.state.index, i);
    assert.equal(g.state.seal.opened, false);
    clear(g);
    if (!i) {
      assert.equal(g.state.seal.opened, true);
      assert.equal(g.state.stats.hitAt, 800);
    }
    if (i < 3) dispatch(g, 'pledge', { text: '我的第' + (i + 1) + '句' });
    const a = defaults(i);
    assert.equal(g.dispatch('judge', a).ok, false);
    dispatch(g, i === 3 ? 'inspect' : 'judge', a, 'model');
    if (i < 3) assert.equal(g.state.promise, '我的第' + (i + 1) + '句');
  }
  assert.equal(g.state.phase, 'report');
  assert.equal(g.state.history.length, 4);
  assert.deepEqual(g.replay(g.log()), g.state);
  dispatch(g, 'again');
  assert.equal(g.state.index, 0);
  assert.match(g.state.line, /上次/);
});
test('idle rescue unlocks after fifteen seconds, does not charge, predicts the next rescue', () => {
  const g = make();
  assert.equal(g.dispatch('rescue').ok, false);
  dispatch(g, 'idle');
  dispatch(g, 'rescue');
  assert.equal(g.state.stats.rescue, true);
  assert.equal(g.dispatch('pledge', { text: 'x'.repeat(51) }).ok, false);
  dispatch(g, 'pledge', { text: '我會走到門口' });
  dispatch(g, 'judge', { ...defaults(0), blocks: 'wall:49,32,52' }, 'model');
  assert.equal(g.state.seal.kind, 'rescue');
  assert.equal(g.state.replaced, true);
  assert.equal(g.state.blocks, rooms[1]);
  dispatch(g, 'idle');
  dispatch(g, 'rescue');
  assert.equal(g.state.seal.opened, true);
});
test('a wildly shaken room plants honey next and the ledger cannot be forged by model fields', () => {
  const g = make();
  for (let i = 0; i < 20; i++) dispatch(g, 'tilt', { action: 'flip', dt: 500 });
  dispatch(g, 'idle');
  dispatch(g, 'rescue');
  dispatch(g, 'pledge', { text: '翻到底' });
  assert.equal(g.dispatch('judge', { ...defaults(0), score: 999 }, { source: 'model' }).ok, false);
  dispatch(g, 'judge', defaults(0), 'model');
  assert.match(g.state.blocks, /honey/);
  assert.match(g.state.sign, /搖/);
});
test('localized preset verdicts use board facts, even if the architect disagrees', async () => {
  const { default: messages } = await import('../src/messages.json', { with: { type: 'json' } });
  for (const copy of Object.values(messages)) {
    const g = make();
    clear(g);
    dispatch(g, 'pledge', { text: copy.presets[1] });
    dispatch(g, 'judge', defaults(0), 'model');
    clear(g);
    dispatch(g, 'pledge', { text: copy.presets[0] });
    dispatch(g, 'judge', { ...defaults(1), verdict: 'kept' }, 'model');
    assert.equal(g.state.history[1].verdict, 'miss');
  }
});
