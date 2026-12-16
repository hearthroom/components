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
  assert.equal(views.at(-1).quote.maxCharge, 30);
  assert.equal(views.at(-1).quote.expectedCharge, 18);
  await Promise.all([gate.accept(), gate.accept()]);
  assert.deepEqual(executions, [[q, { maxCharge: 30 }]]);
  gate.close();
});
test('edits and close prevent a charge, while missing or expired estimates still run directly', async () => {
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
  assert.equal(executions.length, 1);
  assert.equal(executions[0][1], undefined);
  next = { ...makeQuote(), expectedCharge: null };
  gate.edit('two', true);
  await tick();
  assert.equal(views.at(-1).status, 'ready');
  assert.equal(views.at(-1).quote, null);
  await gate.accept();
  assert.equal(executions.length, 2);
  assert.equal(executions[1][1], undefined);
  next = makeQuote();
  gate.edit('three', true);
  await tick();
  gate.edit('four');
  await gate.accept();
  gate.close();
  await gate.accept();
  assert.equal(executions.length, 2);
  assert.ok(count >= 3);
});
test('a throttled estimate explains the delay without refreshing or opening a budget on its own', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  for (const step of [{ code: 'PAUSED', retryAfter: 12 }, { code: 'RATE_LIMITED' }]) {
    let count = 0;
    const { gate, views, executions } = setup(async () => {
      count++;
      return { steps: [{ ...step, ok: false }] };
    });
    gate.edit('next', true);
    await tick();
    assert.equal(views.at(-1).status, 'limited');
    assert.equal(views.at(-1).retryAfter, step.retryAfter);
    ctx.mock.timers.tick(60000);
    await tick();
    await gate.accept();
    assert.equal(count, 1);
    assert.equal(executions.length, 0);
    gate.edit('next', true);
    await tick();
    assert.equal(count, 2);
    gate.close();
  }
});
