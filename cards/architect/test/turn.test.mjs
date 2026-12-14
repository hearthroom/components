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
  return runDoor(g, sources.get(g), quote);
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
      ['open', 56],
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
  assert.equal(await resumeDoor(restored), null);
  assert.equal(restored.state.phase, 'door');
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
// A restore reads the conversation and local save only. Count history and
// quote methods too: a silent lookup would not appear in the model call log.
function trackContext(sdk) {
  const seen = [];
  for (const method of Object.keys(sdk.context)) {
    const original = sdk.context[method];
    sdk.context[method] = (...args) => {
      seen.push(method);
      return original(...args);
    };
  }
  return seen;
}
// Recreate the pre-compact open boundary from an actual in-flight journal.
// Older clients saved this intermediate state before opening a batch.
async function interruptedDoor(cancelled) {
  const { sdk, calls } = fixture(null, 'unknown');
  // This legacy journal predates any admission. A later accepted operation
  // would require a page reload, not cleanup of an unsent batch.
  sdk.context.run = async () => {
    throw Error('offline before admission');
  };
  await cross(make(sdk));
  const snapshot = sdk.save.get('hg-pending');
  calls.length = 0;
  delete snapshot.compact;
  snapshot.batch = snapshot.inFlight = null;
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
  const seen = trackContext(sdk);
  const restored = make(sdk);
  await restored.save.restore();
  await resumeDoor(restored);
  assert.deepEqual(seen, []);
  assert.deepEqual(sdk.save.get('hg-pending'), snapshot);
  assert.equal(restored.turn.pending().state, cancelled ? 'finished' : 'not-sent');
  if (!cancelled) {
    // A stale confirmation can race a pending journal. The failed run must
    // not cancel or clear the outstanding operation on the player's behalf.
    const q = await restored.turn.plan([{ step: 'design', input: { locale: 'en', next: 'again' } }]);
    await runDoor(restored, sdk, q);
    assert.deepEqual(sdk.save.get('hg-pending'), snapshot);
  }
  await resumeDoor(restored, { manual: true });
  assert.ok(!seen.includes('run'));
  assert.equal(restored.state.phase, 'door');
  assert.equal(sdk.save.get('hg-pending'), undefined);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
}
test('an interruption before refusal cleanup also returns to confirmation', () => interruptedDoor(false));
test('a cancelled legacy journal is cleared only when checked by the player', () =>
  interruptedDoor(true));
import { createArchitect, runDoor, resumeDoor } from '../src/paid.mjs';
test('an already opened unresolved batch is never cleared as a refusal', async () => {
  const { sdk, calls } = fixture(null, 'unknown');
  await cross(make(sdk));
  const pending = sdk.save.get('hg-pending');
  assert.ok(pending.batch);
  const restored = make(sdk);
  await restored.save.restore();
  const result = await resumeDoor(restored);
  assert.equal(result.rows.at(-1).status, 'unknown');
  assert.equal(sdk.save.get('hg-pending').batch, pending.batch);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 1);
});
test('switch before the first submission closes the reservation without invoking the model', async () => {
  const { sdk, emit, calls } = fixture();
  let closed = 0;
  sdk.batch.close = async () => {
    closed++;
  };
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
  assert.equal(closed, 1);
  assert.equal(calls.filter((c) => c[0] === 'judge').length, 0);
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
  assert.equal(vars[0].hg.commands, undefined);
});
test('malformed output after a settled charge still has a local fallback', async () => {
  const { sdk } = fixture(null, 'malformed'),
    g = make(sdk);
  const original = sdk.context.run;
  sdk.context.run = async (...args) => ({ ...(await original(...args)), charged: 20 });
  const quote = sdk.context.quote;
  sdk.context.quote = async (id, vars, opts) => ({
    ...(await quote(id, vars, opts)),
    maxCharge: vars.hgRepair ? 48 : 28,
  });
  const result = await cross(g);
  assert.equal(result.rows.at(-1).error, 'budget_exceeded');
  assert.equal(result.rows.at(-1).charged, 0);
  assert.equal(result.charged, 20);
  assert.equal(g.state.index, 1);
  assert.ok(g.state.offline);
});
test('unavailable paid history locks the door before opening a batch', async () => {
  const { sdk, calls } = fixture();
  sdk.context.instances = async () => {
    throw Error('storage unavailable');
  };
  const g = make(sdk);
  play(g);
  const q = await g.turn.plan([{ step: 'design', input: { locale: 'en', next: 'vow' } }]);
  const outcome = await runDoor(g, sdk, q);
  assert.equal(outcome.rows.at(-1).error, 'progress_unverified');
  assert.equal(g.locked, 'progress_unverified');
  assert.equal(g.turn.pending(), null);
  assert.deepEqual(calls, [['estimate']]);
});
test('a missing paid receipt after local restore blocks further play without replacing the save', async () => {
  const { sdk, calls, storage, emit } = fixture();
  await cross(make(sdk));
  storage.get('fixture-admitted').length = 0;
  const saved = structuredClone(storage);
  const page = make(sdk);
  assert.ok(await page.save.restore());
  const notices = [];
  page.on('turn:needs-attention', (row) => notices.push(row.error));
  calls.length = 0;
  const result = await cross(page);
  assert.equal(result.rows.at(-1).error, 'progress_unverified');
  assert.deepEqual(notices, ['progress_unverified']);
  assert.equal(page.turn.pending(), null);
  for (const event of ['conversation:switch', 'back']) {
    emit(event);
    assert.equal(page.locked, 'progress_unverified');
    assert.equal(await page.save.restore(), false);
    assert.equal(page.save.startNew(), false);
    assert.equal(page.dispatch('finishLocal', {}).ok, false);
  }
  assert.deepEqual(calls, [['estimate']]);
  assert.deepEqual(storage, saved);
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
  const seen = trackContext(sdk);
  const resumed = make(sdk);
  await resumed.save.restore();
  assert.equal(resumed.turn.pending().state, 'in-flight');
  const before = keys.length;
  assert.equal((await resumeDoor(resumed)).rows.at(-1).status, 'unknown');
  assert.deepEqual(seen, []);
  assert.equal(keys.length, before);
  await resumeDoor(resumed, { manual: true });
  assert.ok(seen.includes('list'));
  assert.equal(keys.length, before + 1);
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
    if (keys.length <= 2) {
      await run(...args);
      throw Error('lost');
    }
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
    if (keys.length <= 2) {
      await run(...args);
      throw Error('lost');
    }
    return run(...args);
  };
  const game = make(sdk);
  await cross(game);
  await resumeDoor(game, { manual: true });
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
  let result, ready;
  const planned = new Promise((resolve) => {
    ready = resolve;
  });
  const gate = doorQuotes(
    game,
    'en',
    (v) => {
      if (v.status !== 'waiting') ready(v);
    },
    (r) => {
      result = r;
    },
    sdk,
  );
  ctx.after(() => gate.close());
  gate.edit('promise', true);
  const view = await planned;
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
test('no admission after closing the batch requires fresh confirmation without another model call', async () => {
  const { sdk } = fixture();
  let calls = 0;
  sdk.context.run = async () => {
    calls++;
    throw Error('lost');
  };
  const g = make(sdk);
  await cross(g);
  const initial = calls;
  const last = (await resumeDoor(g, { manual: true })).rows.at(-1);
  assert.equal(last.status, 'stopped');
  assert.equal(last.error, 'confirmation_required');
  assert.equal(last.charged, null);
  assert.equal(calls, initial);
  assert.equal(g.turn.pending(), null);
  assert.equal(g.state.phase, 'door');
});
test('a new conversation can play independently, then the old one reconciles the same key', async () => {
  const { sdk, calls } = fixture(null, 'recover');
  // Saves are shared. Each conversation exposes only its own transcript.
  const previous = sdk.context;
  const second = fixture().sdk.context;
  const keys = [];
  for (const context of [previous, second]) {
    const run = context.run;
    context.run = async (...args) => {
      keys.push(args[2].idempotencyKey);
      return run(...args);
    };
  }
  const currentId = () => sdk.context === previous ? 'previous' : 'second';
  sdk.archive.list = async () => ({ items: [{ id: currentId(), isCurrent: true }] });
  const history = sdk.history.list;
  sdk.history.list = async () => ({ ...(await history()), conversationKey: currentId() });
  assert.equal((await cross(make(sdk))).rows.at(-1).status, 'unknown');
  sdk.context = second;
  assert.equal((await cross(make(sdk))).rows.at(-1).status, 'applied');
  sdk.context = previous;
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  const before = keys.length;
  assert.equal((await resumeDoor(restored)).rows.at(-1).status, 'unknown');
  assert.equal(keys.length, before);
  assert.equal((await resumeDoor(restored, { manual: true })).rows.at(-1).status, 'applied');
  assert.equal(restored.state.index, 1);
  assert.equal(keys[0], keys.at(-1));
  assert.equal(new Set(keys).size, 2);
  assert.equal(calls.filter(([name]) => name === 'open').length, 2);
});
test('a rejected budget, execution quote or context retains the wait hint and cannot auto-run on restore', async () => {
  for (const target of ['open', 'quote', 'run']) {
    const { sdk, calls } = fixture();
    const code = target === 'run' ? 'RATE_LIMITED' : 'PAUSED';
    let count = 0;
    const api = target === 'open' ? sdk.batch : sdk.context;
    api[target] = async () => {
      count++;
      throw Object.assign(Error('throttled'), { code, data: { retryAfter: 2.3 } });
    };
    const game = make(sdk);
    const result = await cross(game);
    const row = result.rows.at(-1);
    assert.equal(row.error, code);
    assert.equal(row.retryAfter, 3);
    assert.equal(row.charged, 0);
    assert.equal(game.turn.pending(), null);
    const restored = make(sdk);
    assert.ok(await restored.save.restore());
    assert.equal(await resumeDoor(restored), null);
    assert.equal(restored.state.phase, 'door');
    assert.equal(count, 1);
    assert.equal(calls.filter(([name]) => name === 'open').length, target === 'open' ? 0 : 1);
  }
});
test('only the player can recheck a paused receipt after reload, once per click with the admitted key', async () => {
  const { sdk, calls } = fixture();
  const run = sdk.context.run,
    keys = [];
  sdk.context.run = async (...args) => {
    keys.push(args[2].idempotencyKey);
    if (keys.length === 3) throw Object.assign(Error('paused'), { code: 'PAUSED', retryAfter: 1 });
    if (keys.length === 4) throw Object.assign(Error('limited'), { code: 'RATE_LIMITED' });
    const reply = await run(...args);
    if (keys.length <= 2) throw Error('lost');
    return reply;
  };
  const game = make(sdk);
  await cross(game);
  assert.equal((await resumeDoor(game, { manual: true })).rows.at(-1).retryAfter, 1);
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  const results = [];
  const gate = doorQuotes(
    restored,
    'en',
    () => {},
    (result) => results.push(result),
    sdk,
  );
  await resumeDoor(restored);
  assert.equal(keys.length, 3);
  await Promise.all([gate.reconcile(), gate.reconcile()]);
  assert.equal(keys.length, 4);
  assert.equal(results.at(-1).rows.at(-1).error, 'RATE_LIMITED');
  assert.equal(results.at(-1).rows.at(-1).retryAfter, undefined);
  assert.equal(restored.state.index, 0);
  await gate.restore();
  assert.equal(keys.length, 4);
  await gate.reconcile();
  assert.equal(keys.length, 5);
  assert.equal(new Set(keys).size, 1);
  assert.equal(calls.filter(([name]) => name === 'open').length, 1);
  assert.equal(restored.turn.pending(), null);
  assert.equal(restored.state.index, 1);
});

test('a stale door receives the reload signal without overwriting a later room or replaying the call', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const live = fixture();
  const run = live.sdk.context.run;
  let stale;
  live.sdk.context.run = async (...args) => {
    const reply = await run(...args);
    if (!stale) {
      stale = fixture(null, 'normal', structuredClone(live.storage));
      // The old page has a cached save but sees the latest accepted operations.
      stale.sdk.context.list = live.sdk.context.list;
    }
    return reply;
  };
  const current = make(live.sdk);
  await cross(current);
  ctx.mock.timers.tick(61000);
  await cross(current);
  assert.equal(current.state.index, 2);
  const cached = structuredClone(stale.storage);
  const page = make(stale.sdk);
  const notices = [];
  page.on('turn:needs-attention', (row) => notices.push(row.error));
  await page.save.restore();
  const result = await resumeDoor(page, { manual: true });
  assert.equal(result.rows.at(-1).error, 'newer_progress');
  assert.deepEqual(notices, ['newer_progress']);
  for (const event of ['conversation:switch', 'back']) {
    stale.emit(event);
    assert.equal(await page.save.restore(), false);
    assert.equal(page.locked, 'newer_progress');
    assert.equal(page.save.startNew(), false);
    assert.equal(page.turn.pending(), null);
  }
  assert.equal((await page.save.checkpoint()).ok, false);
  assert.deepEqual(stale.storage, cached);
  assert.deepEqual(stale.calls, []);
  const fresh = make(live.sdk);
  assert.equal(fresh.locked, null);
  assert.ok(await fresh.save.restore());
  assert.deepEqual(fresh.state, current.state);
});
