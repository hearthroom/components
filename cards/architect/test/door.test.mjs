import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorQuotes } from '../src/door.mjs';
const tick = () => new Promise((resolve) => setImmediate(resolve));
const makeQuote = (cap = 30) => ({
  steps: [{ ok: true }],
  expectedCharge: 18,
  maxCharge: cap,
  expiresAt: new Date(Date.now() + 60000).toISOString(),
});
function setup(plan) {
  const executions = [],
    views = [];
  const game = {
    state: { phase: 'door', index: 0 },
    dispatch(_, a) {
      game.state.next = a.text;
      return { ok: true };
    },
    turn: {
      plan,
      async run(q, opts) {
        executions.push([q, opts]);
      },
    },
  };
  const gate = doorQuotes(
    game,
    'zh-Hant',
    (v) => views.push(v),
    () => {},
  );
  return { gate, executions, views, game };
}
test('new input invalidates instantly, stale response cannot win, one accepted cap only', async () => {
  const pending = [];
  const { gate, executions, views, game } = setup(() => new Promise((resolve) => pending.push(resolve)));
  gate.edit('a', true);
  await tick();
  gate.edit('b');
  gate.edit('c', true);
  await tick();
  assert.equal(pending.length, 1);
  pending.shift()(makeQuote(45));
  await tick();
  assert.equal(game.state.next, undefined);
  assert.equal(views.at(-1).quote, undefined);
  const q = makeQuote();
  pending.shift()(q);
  await tick();
  assert.equal(views.at(-1).quote.maxCharge, 60);
  assert.equal(views.at(-1).quote.expectedCharge, 18);
  await Promise.all([gate.accept(), gate.accept()]);
  assert.deepEqual(executions, [[q, { maxCharge: 60 }]]);
  gate.close();
});
test('expiry, edits, close and missing estimates prevent a charge', async () => {
  let next = makeQuote(),
    count = 0;
  const { gate, executions, views } = setup(async () => {
    count++;
    return next;
  });
  gate.edit('one', true);
  await tick();
  next.expiresAt = new Date(0).toISOString();
  await gate.accept();
  next = { ...makeQuote(), expectedCharge: null };
  gate.edit('two', true);
  await tick();
  assert.equal(views.at(-1).status, 'error');
  await gate.accept();
  next = makeQuote();
  gate.edit('three', true);
  await tick();
  gate.edit('four');
  await gate.accept();
  gate.close();
  await gate.accept();
  assert.equal(executions.length, 0);
  assert.ok(count >= 3);
});
