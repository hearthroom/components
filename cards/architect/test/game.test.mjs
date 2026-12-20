import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../../components/game-core/dist/index.mjs';
import { rooms, compile, solve, actions, orient } from '../src/room.mjs';
import { architect, defaults, LIMITS } from '../src/game.mjs';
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
    const a = defaults(i);
    if (i < 3) a.confirmed = '我的第' + (i + 1) + '句';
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
  assert.equal(
    g.dispatch('judge', { ...defaults(0), confirmed: 'x'.repeat(51) }, { source: 'model' }).ok,
    false,
  );
  dispatch(g, 'judge', { ...defaults(0), confirmed: '我會走到門口', blocks: 'wall:49,32,52' }, 'model');
  assert.equal(g.state.seal.kind, 'rescue');
  assert.equal(g.state.replaced, true);
  assert.equal(g.state.blocks, rooms[1]);
  dispatch(g, 'idle');
  dispatch(g, 'rescue');
  assert.equal(g.state.seal.opened, true);
});
test('a long line or sign is cut with an ellipsis and a long layout falls back, none of them refused', () => {
  const g = make();
  clear(g);
  const a = { ...defaults(0), confirmed: '走到門口', line: '話'.repeat(LIMITS.line + 9), sign: '牌'.repeat(LIMITS.sign + 3), blocks: 'x'.repeat(LIMITS.blocks + 1) };
  dispatch(g, 'judge', a, 'model');
  assert.equal(Array.from(g.state.line).length, LIMITS.line);
  assert.ok(g.state.line.endsWith('…'));
  assert.equal(Array.from(g.state.sign).length, LIMITS.sign);
  assert.ok(g.state.sign.endsWith('…'));
  assert.equal(g.state.replaced, true);
  assert.equal(g.state.blocks, rooms[1]);
});
test('a wildly shaken room plants honey next and the ledger cannot be forged by model fields', () => {
  const g = make();
  for (let i = 0; i < 20; i++) dispatch(g, 'tilt', { action: 'flip', dt: 500 });
  dispatch(g, 'idle');
  dispatch(g, 'rescue');
  assert.equal(
    g.dispatch('judge', { ...defaults(0), confirmed: '翻到底', score: 999 }, { source: 'model' }).ok,
    false,
  );
  dispatch(g, 'judge', { ...defaults(0), confirmed: '翻到底' }, 'model');
  assert.match(g.state.blocks, /honey/);
  assert.match(g.state.sign, /搖/);
});
test('localized preset verdicts use board facts, even if the architect disagrees', async () => {
  const { default: messages } = await import('../src/messages.json', { with: { type: 'json' } });
  for (const copy of Object.values(messages)) {
    const g = make();
    clear(g);
    dispatch(g, 'judge', { ...defaults(0), confirmed: copy.presets[1] }, 'model');
    clear(g);
    dispatch(g, 'judge', { ...defaults(1), confirmed: copy.presets[0], verdict: 'kept' }, 'model');
    assert.equal(g.state.history[1].verdict, 'miss');
  }
});

test('a legacy speaker reaction cannot claim a coin that the board did not award', async () => {
  const { translated } = await import('../src/copy.mjs');
  const g = make();
  clear(g);
  const defy = '你碰金幣了！';
  dispatch(g, 'judge', {
    ...defaults(0), confirmed: '我不碰金幣', blocks: rooms[0], bet: 'coin', defy,
  }, 'model');
  dispatch(g, 'tilt', { action: 'flip', dt: 800 });
  assert.equal(g.state.board.hit, true);
  assert.equal(g.state.board.coin, false);
  assert.equal(g.state.seal.opened, false);
  assert.notEqual(translated(g.state, 'line'), defy);
  assert.deepEqual(g.replay(g.log()), g.state);
});

test('the same board facts drive the live vow indicator and the verdict in all locales', async () => {
  const { promiseStatus } = await import('../src/game.mjs');
  const { default: messages } = await import('../src/messages.json', { with: { type: 'json' } });
  const state = make().state;
  assert.deepEqual(promiseStatus(state), { key: 'switchNo', broken: false });
  assert.deepEqual(promiseStatus({ ...state, board: { plate: true } }), { key: 'switchYes', broken: true });
  for (const copy of Object.values(messages)) {
    const room = { index: 1, board: { coin: false, hit: false }, stats: { turns: 3 } };
    assert.equal(promiseStatus({ ...room, promise: 'I might find a coin.' }), null);
    for (const [i, [ok, broken]] of [['coinNo', 'coinYes'], ['turnsIn', 'turnsOver'], ['megaNo', 'megaYes']].entries()) {
      const promise = copy.presets[i];
      assert.deepEqual(promiseStatus({ ...room, promise }), { key: ok, broken: false });
      assert.deepEqual(promiseStatus({ ...room, promise, stats: { turns: 4 }, board: { coin: true, hit: true } }),
        { key: broken, broken: true });
      assert.ok(copy.judges[ok] && copy.judges[broken]);
    }
  }
});

test('a box can trigger the first switch while the hero never steps on it', async () => {
  const { promiseStatus } = await import('../src/game.mjs');
  const { translated } = await import('../src/copy.mjs');
  const g = make();
  for (const action of ['flip', 'left', 'left']) {
    dispatch(g, 'tilt', { action, dt: 800 });
    assert.notEqual(g.state.board.hero, 32);
  }
  assert.equal(g.state.board.box, 32);
  assert.equal(promiseStatus(g.state).key, 'switchYes');
  assert.equal(translated(g.state, 'promise'), '我不觸發開關也能出去');
});
