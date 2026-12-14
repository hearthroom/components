import { doorQuotes } from '../src/door.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../../components/game-core/dist/index.mjs';
import { fixture } from '../qa/sdk.mjs';
import { architect, judgeSchema, reportSchema } from '../src/game.mjs';
import { actions, orient, compile, solve } from '../src/room.mjs';
import { readFileSync } from 'node:fs';
const sources = new WeakMap();
function make(sdk) {
  const g = createArchitect(createGame, sdk, { seed: 'demo' });
  sources.set(g, sdk);
  return g;
}
function play(g) {
  for (const d of solve(compile(g.state.blocks))) {
    const action = actions.find((a) => -orient(g.state.basis, a)[1] === d);
    assert.ok(g.dispatch('tilt', { action, dt: 1100 }).ok);
  }
  assert.equal(g.state.phase, 'door');
}
async function cross(g) {
  play(g);
  const quote = await g.turn.plan([
    { step: g.state.index === 3 ? 'report' : 'design', input: { locale: 'zh-Hant', next: '翻到底' } },
  ]);
  assert.equal(quote.expectedCharge, 20);
  return runDoor(g, sources.get(g), quote, '翻到底');
}
test('card tools match the game commands and pinned, non-adult tags', () => {
  const card = JSON.parse(readFileSync(new URL('../card.json', import.meta.url)));
  const { tags } = JSON.parse(readFileSync(new URL('../../../contracts/game-tags.json', import.meta.url)));
  assert.equal(card.game.tags[1], 4191);
  for (const id of card.game.tags) assert.ok(tags.some((t) => t.id === id && !t.adult));
  for (const tool of card.tools)
    assert.deepEqual(tool.schema, { judge: judgeSchema, inspect: reportSchema }[tool.name]);
});
test('four confirmed quotes, durable restart, three layouts then one inspection', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { sdk, calls } = fixture();
  const g = make(sdk);
  for (let i = 0; i < 4; i++) {
    ctx.mock.timers.tick(61000); // Model normal time between rooms without waiting for the SDK write window.
    const receipt = await cross(g);
    assert.equal(receipt.rows.at(-1).status, 'applied');
    assert.equal(receipt.charged, 20);
  }
  assert.equal(g.state.phase, 'report');
  assert.deepEqual(
    calls.filter((x) => x[0] !== 'estimate'),
    ['judge', 'judge', 'judge', 'inspect'].flatMap((name, i) => [
      ['open', 28],
      [name, i + 1],
    ]),
  );
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  assert.deepEqual(restored.state, g.state);
  assert.equal(await restored.turn.resume(), null);
});
test('invalid room is replaced and rejected tool output repairs once within one cap', async () => {
  for (const mode of ['invalid', 'malformed']) {
    const { sdk, calls } = fixture(null, mode),
      g = make(sdk);
    const result = await cross(g);
    assert.equal(g.state.index, 1);
    assert.equal(result.rows.at(-1).status, mode === 'malformed' ? 'fallback' : 'applied');
    assert.ok(g.state.replaced || g.state.offline);
    assert.equal(calls.filter((x) => x[0] === 'open').length, 1);
    assert.equal(calls.filter((x) => x[0] === 'judge').length, mode === 'malformed' ? 2 : 1);
  }
});
test('ambiguous transport never advances and never reports zero charge', async () => {
  const { sdk } = fixture(null, 'unknown'),
    g = make(sdk);
  const r = await cross(g);
  assert.equal(r.rows.at(-1).status, 'unknown');
  assert.equal(r.charged, null);
  assert.equal(g.state.phase, 'door');
});
test('insufficient credits cannot silently open another batch after reload', async () => {
  const { sdk, calls } = fixture();
  const open = sdk.batch.open;
  sdk.batch.open = async () => {
    throw Object.assign(Error('denied'), { code: 'INSUFFICIENT' });
  };
  const game = make(sdk);
  play(game);
  const quote = await game.turn.plan([{ step: 'design', input: { locale: 'zh-Hant', next: '翻到底' } }]);
  const result = await runDoor(game, sdk, quote);
  assert.equal(result.refused, true);
  assert.equal(sdk.save.get('hg-pending'), undefined);
  sdk.batch.open = open;
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  assert.equal(await resumeDoor(restored, sdk), null);
  assert.equal(restored.state.phase, 'door');
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
// A reload may see either v1 write, regardless of which version is now running.
// Capture an actual core snapshot at the open boundary, before its cleanup.
async function interruptedDoor(cancelled) {
  const { sdk, calls } = fixture();
  const open = sdk.batch.open;
  let snapshot;
  sdk.batch.open = async () => {
    snapshot = sdk.save.get('hg-pending');
    throw Object.assign(Error('denied'), { code: 'INSUFFICIENT' });
  };
  await cross(make(sdk));
  sdk.batch.open = open;
  assert.equal(snapshot.offset, 0);
  if (cancelled) {
    snapshot.offset = 1;
    snapshot.rows.push({
      step: 'design',
      channel: 'context',
      status: 'stopped',
      charged: 0,
      settled: true,
      error: 'cancelled',
    });
  }
  await sdk.save.set('hg-pending', snapshot);
  const restored = make(sdk);
  await restored.save.restore();
  await resumeDoor(restored, sdk);
  assert.equal(restored.state.phase, 'door');
  assert.equal(sdk.save.get('hg-pending'), undefined);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
}
test('an interruption before refusal cleanup also returns to confirmation', () => interruptedDoor(false));
test('cancelled journal surviving a failed completion checkpoint is cleared on reload', () =>
  interruptedDoor(true));
import { createArchitect, runDoor, resumeDoor } from '../src/paid.mjs';
test('an already opened unresolved batch is never cleared as a refusal', async () => {
  const { sdk, calls } = fixture(null, 'unknown');
  await cross(make(sdk));
  const pending = sdk.save.get('hg-pending');
  assert.ok(pending.batch);
  const restored = make(sdk);
  await restored.save.restore();
  const result = await resumeDoor(restored, sdk);
  assert.equal(result.rows.at(-1).status, 'unknown');
  assert.equal(sdk.save.get('hg-pending').batch, pending.batch);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 1);
});
test('switch during initial pending write never opens a batch', async () => {
  const { sdk, emit, calls } = fixture();
  const original = sdk.save.set;
  let switched = false;
  sdk.save.set = async (k, v) => {
    await original(k, v);
    if (k === 'hg-pending' && !switched) {
      switched = true;
      emit('conversation:switch');
    }
  };
  const g = make(sdk);
  await cross(g).catch(() => {});
  assert.equal(switched, true);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
test('the model sees only the confirmed vow, never a discarded draft', async () => {
  const { sdk } = fixture();
  const vars = [];
  const original = sdk.context.run;
  sdk.context.run = (id, v, o) => {
    vars.push(v);
    return original(id, v, o);
  };
  const g = make(sdk);
  play(g);
  let done;
  const gate = doorQuotes(
    g,
    'en',
    (v) => {
      if (v.quote) done();
    },
    () => {},
    sdk,
  );
  for (const text of ['discard me', 'my actual promise']) {
    await new Promise((resolve) => {
      done = resolve;
      gate.edit(text, true);
    });
  }
  await gate.accept();
  assert.doesNotMatch(JSON.stringify(vars), /discard me/);
  assert.equal(g.state.promise, 'my actual promise');
});
test('malformed output after a settled charge still has a local fallback', async () => {
  const { sdk } = fixture(null, 'malformed'),
    g = make(sdk);
  const original = sdk.context.run;
  sdk.context.run = async (...args) => ({ ...(await original(...args)), charged: 20 });
  const result = await cross(g);
  assert.equal(result.charged, 20);
  assert.equal(g.state.index, 1);
  assert.ok(g.state.offline);
});
test('preflight save failure is retryable without opening a batch', async () => {
  const { sdk, calls } = fixture();
  sdk.save.set = async () => {
    throw Error('storage unavailable');
  };
  const g = make(sdk);
  play(g);
  const q = await g.turn.plan([{ step: 'design', input: { locale: 'en', next: 'vow' } }]);
  assert.ok((await runDoor(g, sdk, q)).saveFailed);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
test('failed persistence of an opened batch is not a refusal and closes the batch', async () => {
  const { sdk } = fixture();
  const save = sdk.save.set;
  let closed = 0;
  sdk.save.set = async (k, v) => {
    if (v?.batch) throw Error('cannot persist opened batch');
    await save(k, v);
  };
  sdk.batch.close = async () => {
    closed++;
  };
  const g = make(sdk);
  play(g);
  const q = await g.turn.plan([{ step: 'design', input: { locale: 'en', next: 'vow' } }]);
  const result = await runDoor(g, sdk, q);
  assert.equal(closed, 1);
  assert.equal(result.refused, undefined);
  assert.equal(result.rows[0].status, 'unknown');
});
test('recovery uses only the public pending API and preserves the request key', async () => {
  const { sdk } = fixture(null, 'unknown');
  const keys = [];
  const original = sdk.context.run;
  sdk.context.run = (...a) => {
    keys.push(a[2].idempotencyKey);
    return original(...a);
  };
  await cross(make(sdk));
  const resumed = make(sdk);
  await resumed.save.restore();
  assert.equal(resumed.turn.pending().state, 'in-flight');
  const publicOnly = {
    ...sdk,
    save: {
      get() {
        throw Error('card must not inspect core keys');
      },
    },
  };
  await resumeDoor(resumed, publicOnly);
  assert.equal(keys.length, 4);
  assert.equal(new Set(keys).size, 1);
});
test('insufficient credits permit a durable local report without another model request', async () => {
  const { sdk, calls } = fixture();
  const g = make(sdk);
  await cross(g);
  sdk.batch.open = async () => {
    throw Object.assign(Error('insufficient'), { code: 'INSUFFICIENT' });
  };
  const r = await cross(g);
  assert.equal(r.rows[0].error, 'INSUFFICIENT');
  const count = calls.length;
  assert.ok(g.dispatch('finishLocal', {}).ok);
  assert.equal(g.state.phase, 'report');
  assert.equal(g.state.history.length, 2);
  assert.equal(g.state.history[1].verdict, 'none');
  assert.equal(g.state.local, true);
  assert.equal(g.dispatch('finishLocal', {}).ok, false);
  assert.ok((await g.save.checkpoint()).ok);
  const restored = make(sdk);
  await restored.save.restore();
  assert.deepEqual(restored.state, g.state);
  assert.ok(restored.dispatch('again', {}).ok);
  assert.ok(!restored.state.local);
  assert.equal(calls.length, count);
});
test('one reconciliation after a lost response uses the same request and no fresh batch', async () => {
  const { sdk, calls } = fixture();
  const run = sdk.context.run,
    keys = [];
  sdk.context.run = async (...args) => {
    keys.push(args[2].idempotencyKey);
    if (keys.length <= 2) throw Error('lost');
    return run(...args);
  };
  const g = make(sdk);
  await cross(g);
  const results = [];
  const gate = doorQuotes(
    g,
    'en',
    () => {},
    (r) => results.push(r),
    sdk,
  );
  await Promise.all([gate.reconcile(), gate.reconcile()]);
  assert.equal(results.length, 1);
  assert.equal(g.state.index, 1);
  assert.equal(g.turn.pending(), null);
  assert.equal(keys.length, 3);
  assert.equal(new Set(keys).size, 1);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 1);
});
test('checking an invalid original response never initiates a new repair request', async () => {
  const { sdk } = fixture(null, 'malformed'),
    keys = [];
  const run = sdk.context.run;
  sdk.context.run = async (...args) => {
    keys.push(args[2].idempotencyKey);
    if (keys.length <= 2) throw Error('lost');
    return run(...args);
  };
  const game = make(sdk);
  await cross(game);
  await resumeDoor(game);
  assert.equal(new Set(keys).size, 1);
  assert.equal(game.state.index, 1);
  assert.equal(game.state.offline, true);
});
test('a player can finish before a door without billing or scoring the unfinished room', async () => {
  const { sdk, calls } = fixture();
  const g = make(sdk);
  assert.ok(g.dispatch('tilt', { action: 'flip', dt: 200 }).ok);
  assert.ok(g.dispatch('finishLocal', {}).ok);
  assert.equal(g.state.early, true);
  assert.equal(g.state.phase, 'report');
  assert.deepEqual(g.state.history, []);
  assert.ok(g.dispatch('again', {}).ok);
  assert.ok(!g.state.early);
  assert.deepEqual(calls, []);
  await cross(g);
  const before = structuredClone(g.state.history);
  const count = calls.length;
  assert.ok(g.dispatch('finishLocal', {}).ok);
  assert.deepEqual(g.state.history, before);
  assert.equal(calls.length, count);
});
test('the accepted door budget covers one paid repair and no invalid verdict', async (ctx) => {
  const { sdk, calls } = fixture(null, 'malformed');
  const run = sdk.context.run;
  sdk.context.run = async (...args) => ({ ...(await run(...args)), charged: 20 });
  const game = make(sdk);
  assert.ok(game.dispatch('idle', {}).ok);
  assert.ok(game.dispatch('rescue', {}).ok);
  let view, result;
  const gate = doorQuotes(
    game,
    'en',
    (v) => {
      view = v;
    },
    (r) => {
      result = r;
    },
    sdk,
  );
  ctx.after(() => gate.close());
  gate.edit('promise', true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(view.quote.maxCharge, 56);
  await gate.accept();
  assert.deepEqual(
    calls.filter(([name]) => name !== 'estimate'),
    [
      ['open', 56],
      ['judge', 1],
      ['judge', 1],
    ],
  );
  assert.equal(result.charged, 40);
  assert.equal(game.state.history[0].verdict, 'none');
  assert.equal(game.state.history[0].noAnswer, true);
  assert.equal(game.state.index, 1);
  assert.equal(game.state.stats.turns, 0);
});
