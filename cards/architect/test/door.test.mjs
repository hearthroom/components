import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorQuotes } from '../src/door.mjs';

function setup() {
  const executions = [],
    views = [];
  let planCalls = 0;
  const game = {
    state: { phase: 'door', index: 0 },
    turn: {
      async plan() {
        planCalls++;
        throw new Error('plan should not be called');
      },
      async run(steps, opts) {
        executions.push([steps, opts]);
        return { rows: [{ status: 'applied', settled: true, charged: 10 }] };
      },
    },
  };
  const gate = doorQuotes(
    game,
    'zh-Hant',
    (v) => views.push(v),
    () => {},
  );
  return { gate, executions, views, game, getPlanCalls: () => planCalls };
}

test('valid boast enables direct execution without pre-turn quote, and close/empty prevent spending', async () => {
  const { gate, executions, views, getPlanCalls } = setup();
  gate.edit('   ');
  assert.equal(views.at(-1).status, 'empty');
  await gate.accept();
  assert.equal(executions.length, 0);

  gate.edit('我不碰金幣');
  assert.equal(views.at(-1).status, 'ready');
  assert.equal(getPlanCalls(), 0, 'must not call turn.plan');

  await Promise.all([gate.accept(), gate.accept()]);
  assert.equal(executions.length, 1, 'duplicate clicks send only one direct run');
  assert.equal(executions[0][1], undefined, 'no maxCharge batch option passed');
  assert.deepEqual(executions[0][0], [{ step: 'design', input: { locale: 'zh-Hant', next: '我不碰金幣' } }]);

  gate.edit('再來一次');
  gate.close();
  await gate.accept();
  assert.equal(executions.length, 1, 'closed door does not execute');
});

test('final room door allows empty boast and runs report step directly', async () => {
  const { gate, executions, views, game } = setup();
  game.state.index = 3;
  gate.edit('');
  assert.equal(views.at(-1).status, 'ready');
  await gate.accept();
  assert.equal(executions.length, 1);
  assert.deepEqual(executions[0][0], [{ step: 'report', input: { locale: 'zh-Hant', next: '' } }]);
});
