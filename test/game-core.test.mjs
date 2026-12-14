import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { createGame, hashState } from '../components/game-core/src/index.mjs';

const tool = 'move';
const planSteps = [{ step: 'resolve' }];
const quote = { expectedCharge: 2, maxCharge: 3, expiresAt: '2099-12-31T12:00:00Z' };
const model = (by = 2) => ({
  status: 'complete', text: 'ok', charged: 2, settled: true,
  toolCall: { valid: true, name: tool, args: { by } },
});
const noArgs = { type: 'object', maxProperties: 0 };

function definition(overrides = {}) {
  return {
    id: 'fixture-game',
    saveVersion: 1,
    initial: (seed) => ({ seed, value: 0 }),
    commands: {
      move: {
        description: 'Move by a number',
        schema: { type: 'object', required: ['by'], additionalProperties: false, properties: { by: { type: 'integer' } } },
        validate: (_, { by }) => by === 0 ? 'Zero move' : null,
        apply(state, { by }) {
          state.value += by;
          return [{ type: 'moved' }];
        },
      },
      roll: {
        description: 'Roll',
        schema: noArgs,
        apply(state, _, { rng }) {
          state.value += rng.int(100);
          return [];
        },
      },
      broken: {
        description: 'Reject after changing the draft',
        schema: noArgs,
        apply(state, _, { rng }) {
          state.value += rng.int(100);
          throw new Error('reject');
        },
      },
    },
    project: (state) => ({ before: state.value }),
    steps: {
      resolve: { version: 1, channel: 'context', context: 'turn', tool, purpose: 'resolve',
        fallback: () => ({ name: tool, args: { by: 1 } }) },
      main: { version: 1, channel: 'main', tool, purpose: 'resolve', text: () => 'Recorded move',
        fallback: () => ({ name: tool, args: { by: 100 } }) },
    },
    ...overrides,
  };
}

function fixture({ stored = new Map(), transcript = { id: 'opaque', messages: [], contexts: [], revision: '1' } } = {}) {
  const writes = [];
  const calls = [];
  let listeners = new Map();
  const sdk = {
    capabilities: () => ({ contexts: true }),
    message: { capabilities: () => ({ tools: true }), async send(...args) { calls.push(['send', ...args]); } },
    generation: { get: () => ({ phase: 'idle' }) },
    history: {
      capabilities: () => ({ available: true }),
      async list() { return { conversationKey: 'history-' + transcript.id, revision: transcript.revision,
        complete: true, cursor: null, items: structuredClone(transcript.messages) }; },
    },
    archive: { async list() { return { items: [{ id: transcript.id, isCurrent: true }] }; } },
    save: {
      get: (key) => structuredClone(stored.get(key)),
      keys: () => [...stored.keys()],
      async set(key, value) { writes.push(key); stored.set(key, structuredClone(value)); },
      async remove(key) { stored.delete(key); },
    },
    batch: {
      async open(opts) { calls.push(['open', opts]); return { batchId: 'batch', ...quote, maxCharge: opts.maxCharge }; },
      async close(id) { calls.push(['close', id]); return { charged: 0, settled: true }; },
    },
    context: {
      async quoteMany(items) { calls.push(['plan', items]); return items.map(() => ({ ok: true, quote })); },
      async quote(id, vars, opts) { calls.push(['quote', id, vars, opts]); return quote; },
      async run(id, vars, opts) { calls.push(['run', id, vars, opts]); return model(); },
      async instances() { return [{ context: 'turn', instance: '', source: 'card' }]; },
      async list() { return { entries: structuredClone(transcript.contexts), nextAfterSeq: 0 }; },
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(listener);
    },
  };
  return { sdk, calls, stored, writes, transcript,
    admit(vars) {
      const seq = (transcript.contexts.at(-1)?.seq ?? 0) + 1;
      const callId = `context-${seq}`;
      transcript.contexts.push({ role: 'user', seq, callId, vars: structuredClone(vars) });
      return callId;
    },
    emit(event, payload) { for (const listener of listeners.get(event) ?? []) listener(payload); } };
}

function nextGameEvent(game, type) {
  return new Promise(resolve => {
    const stop = game.on(type, event => { stop(); resolve(event); });
  });
}

test('commands are atomic, share schema validation, and replay the seeded RNG', async () => {
  const def = definition();
  const game = createGame(def, {}, { seed: 'custom seed' });
  assert.equal(game.dispatch('move', { by: '2' }, { source: 'model' }).ok, false);
  assert.equal(game.dispatch('broken', {}).ok, false);
  assert.equal(game.dispatch('move', { by: 2 }).ok, true);
  assert.equal(game.dispatch('roll', {}).ok, true);
  const observed = game.state;
  assert.equal(Reflect.set(observed, 'value', 999) && game.state.value === 999, false);
  assert.deepEqual(game.replay(game.log()), game.state);
  assert.equal(await hashState({ b: 2, a: 1 }), await hashState({ a: 1, b: 2 }));
  assert.deepEqual(game.log().map((row) => row.g), [1, 2]);
});

test('planning charges nothing, stale confirmation cannot run, and each final quote uses the actual input', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk, { seed: 'custom' });
  const stale = await game.turn.plan(planSteps);
  assert.equal(stale.expectedCharge, 2);
  assert.equal(stale.maxCharge, 6);
  assert.equal(f.calls.some(([kind]) => kind === 'open' || kind === 'run'), false);
  game.dispatch(tool, { by: 1 });
  await assert.rejects(game.turn.run(stale, { maxCharge: 6 }), /stale/i);
  const confirmed = await game.turn.plan([...planSteps, ...planSteps]);
  assert.equal(confirmed.expectedCharge, 4);
  assert.equal(confirmed.maxCharge, 12);
  const result = await game.turn.run(confirmed, { maxCharge: 6 });
  assert.equal(result.charged, 4);
  const quotes = f.calls.filter(([kind]) => kind === 'quote');
  const runs = f.calls.filter(([kind]) => kind === 'run');
  assert.equal(quotes[1][2].before, 3);
  assert.deepEqual(quotes[1][2], runs[1][2]);
  assert.equal(runs[1][2].hg.commands[0].args.by, 2);
  assert.equal(runs[0][2].hg.execution, runs[1][2].hg.execution);
  assert.notEqual(runs[0][2].hg.operation, runs[1][2].hg.operation);
  assert.equal(game.state.value, 5);
});

test('unsettled context stops unknown, recovers with the same key, then a new route uses a new key', async () => {
  const f = fixture();
  const run = f.sdk.context.run;
  const debits = new Map();
  let canReadSettlement = false;
  f.sdk.context.run = async (...args) => {
    const result = await run(...args);
    const key = args[2].idempotencyKey;
    if (!debits.has(key)) {
      debits.set(key, result.charged);
      f.admit(args[1]);
    }
    return { ...result, settled: canReadSettlement };
  };
  const game = createGame(definition(), f.sdk, { seed: 'seed' });
  const attention = [];
  game.on('turn:needs-attention', (event) => attention.push(event));
  const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.deepEqual(result.rows.map((row) => row.status), ['unknown']);
  assert.equal(game.state.value, 0);
  assert.equal(attention.length, 1);
  const keys = () => f.calls.filter(([kind]) => kind === 'run').map((call) => call[3].idempotencyKey);
  assert.equal(new Set(keys()).size, 1);
  canReadSettlement = true;
  const reopened = createGame(definition(), f.sdk, { seed: 'different' });
  const resumed = await reopened.turn.resume();
  assert.equal(resumed.rows.at(-1).status, 'applied');
  assert.equal(resumed.charged, 2);
  assert.equal(reopened.state.value, 2);
  assert.equal(new Set(keys()).size, 1);
  assert.deepEqual([...debits.values()], [2]);
  await reopened.save.checkpoint();
  assert.equal(await reopened.save.restore(), true);
  await reopened.turn.run(await reopened.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(new Set(keys()).size, 2);
  assert.deepEqual([...debits.values()], [2, 2]);
});

test('main chat with unknown identity never adopts another tab reply, falls back, or resends', async () => {
  const f = fixture();
  f.transcript.messages.push({ id: 'from-another-tab', role: 'user', complete: true, replyTo: null });
  const game = createGame(definition(), f.sdk, { seed: 'seed', mainReplyTimeoutMs: 15 });
  const result = await game.turn.run(await game.turn.plan([{ step: 'main' }, ...planSteps]), { maxCharge: 10 });
  assert.equal(result.rows[0].status, 'unknown');
  assert.equal(result.rows[0].charged, null);
  assert.equal(result.rows[0].error, 'confirmation_timeout');
  f.transcript.messages.push({ id: 'unrelated-answer', role: 'ai', complete: true,
    replyTo: 'from-another-tab', toolCall: model().toolCall });
  const reopened = createGame(definition(), f.sdk, { seed: 'seed' });
  await reopened.turn.resume();
  assert.equal(f.calls.filter(([kind]) => kind === 'send').length, 1);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 0);
  assert.equal(reopened.state.value, 0);
});

function completeMainReply(f, id, toolCall = model().toolCall, content = 'Recorded move') {
  f.transcript.revision = '2';
  f.transcript.messages.push(
    { id: `user-${id}`, role: 'user', complete: true, replyTo: null, content },
    { id, role: 'ai', complete: true, replyTo: `user-${id}`, toolCall },
  );
  f.emit('message:done', { id: `shell-${id}`, serverId: id, role: 'ai', toolCall });
}

test('live main chat adopts a new terminal tool reply without B2 or spending the remaining budget', async () => {
  const f = fixture();
  f.sdk.message.send = async () => {
    f.calls.push(['send']);
    completeMainReply(f, 'answer');
  };
  const game = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 15 });
  const blockers = [];
  game.on('turn:needs-attention', event => blockers.push(event));
  const result = await game.turn.run(await game.turn.plan([{ step: 'main' }, ...planSteps]), { maxCharge: 10 });
  assert.deepEqual(result.rows.map(row => row.status), ['applied', 'stopped']);
  assert.equal(result.rows[0].charged, null);
  assert.equal(result.rows[1].error, 'main_charge_unknown');
  assert.equal(game.state.value, 2);
  assert.deepEqual(blockers, []);
  assert.equal(f.calls.filter(([kind]) => kind === 'send').length, 1);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
});

test('live main chat keeps unrelated or competing same-text replies unresolved', async () => {
  for (const scenario of ['foreign text', 'same text', 'multiple replies', 'wrong conversation']) {
    const f = fixture();
    f.sdk.message.send = async () => {
      if (scenario === 'foreign text') completeMainReply(f, 'elsewhere', model().toolCall, 'Other tab text');
      if (scenario === 'same text') { completeMainReply(f, 'elsewhere'); completeMainReply(f, 'own'); }
      if (scenario === 'multiple replies') {
        completeMainReply(f, 'own');
        f.transcript.messages.push({ id: 'another-answer', role: 'ai', complete: true, replyTo: 'user-own', toolCall: model().toolCall });
      }
      if (scenario === 'wrong conversation') { f.transcript.id = 'changed'; completeMainReply(f, 'moved'); }
    };
    const game = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 12 });
    const result = await game.turn.run(await game.turn.plan([{ step: 'main' }, ...planSteps]), { maxCharge: 10 });
    assert.equal(result.rows[0].error, 'confirmation_timeout', scenario);
    assert.equal(game.state.value, 0, scenario);
    assert.equal(f.calls.some(([kind]) => kind === 'run'), false, scenario);
  }
});

test('reopening after the main result was saved restores it and never sends again', async () => {
  const f = fixture();
  const write = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    await write(key, value);
    if (key === 'hg-pending' && value.completed) throw new Error('Closed after persisting the result');
  };
  f.sdk.message.send = async () => {
    f.calls.push(['send']);
    completeMainReply(f, 'own');
  };
  const first = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 50 });
  const prepared = await first.turn.plan([{ step: 'main' }, ...planSteps]);
  await assert.rejects(first.turn.run(prepared, { maxCharge: 10 }), /Closed after persisting the result/);
  f.sdk.save.set = write;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.save.restore(), true);
  assert.equal(reopened.state.value, 2);
  assert.equal(f.calls.filter(([kind]) => kind === 'send').length, 1);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
  assert.equal(await reopened.turn.resume(), null);
});

test('a late same-text conflict before the final history check stays unresolved', async () => {
  const f = fixture();
  const list = f.sdk.history.list;
  let checks = 0;
  f.sdk.history.list = async (options) => {
    if (options.content && f.transcript.messages.some(({ id }) => id === 'own') && ++checks === 2) {
      completeMainReply(f, 'other');
      f.transcript.revision = '3';
    }
    return list(options);
  };
  f.sdk.message.send = async () => completeMainReply(f, 'own');
  const game = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 18 });
  const result = await game.turn.run(await game.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
  assert.equal(result.rows[0].error, 'confirmation_timeout');
  assert.equal(game.state.value, 0);
  const reopened = createGame(definition(), f.sdk);
  assert.equal((await reopened.turn.resume()).rows[0].status, 'unknown');
  assert.equal(reopened.state.value, 0);
});

test('live main chat ignores a replay and waits through generation before using its fallback', async () => {
  const f = fixture();
  f.transcript.messages.push({ id: 'old-answer', role: 'ai', complete: true, replyTo: null, toolCall: model().toolCall });
  let phase = 'idle';
  f.sdk.generation.get = () => ({ phase });
  let sendStarted;
  const sent = new Promise(resolve => { sendStarted = resolve; });
  f.sdk.message.send = async () => {
    f.emit('message:done', { serverId: 'old-answer', role: 'ai' });
    phase = 'writing';
    f.emit('generation:phase', { phase });
    sendStarted();
  };
  const game = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 10 });
  const blockers = [];
  game.on('turn:needs-attention', event => blockers.push(event));
  const running = game.turn.run(await game.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
  await sent;
  await pause(30);
  assert.equal(game.state.value, 0);
  assert.deepEqual(blockers, []);
  completeMainReply(f, 'new-answer', null);
  phase = 'idle';
  f.emit('generation:phase', { phase });
  const result = await running;
  assert.equal(result.rows[0].status, 'fallback');
  assert.equal(game.state.value, 100);
  assert.deepEqual(blockers, []);
});

test('fork recovery uses the custom initial seed and fails closed on a gap or missing baseline', async () => {
  const f = fixture();
  const first = createGame(definition(), f.sdk, { seed: 'author-selected seed' });
  const run = f.sdk.context.run;
  first.dispatch('roll', {});
  f.sdk.context.run = async (...args) => {
    f.transcript.contexts.push({ seq: 1, vars: structuredClone(args[1]) });
    await run(...args);
    return { ...model(), toolCall: null, status: 'failed' };
  };
  const def = definition();
  def.steps.resolve.fallback = () => null;
  await createGame(def, f.sdk).save.restore();
  const expected = first.state;
  await first.turn.run(await first.turn.plan(planSteps), { maxCharge: 3 });
  f.transcript.id = 'fork';
  f.stored.clear();
  const fork = createGame(def, f.sdk, { seed: 'irrelevant' });
  assert.equal(await fork.save.restore(), true);
  assert.deepEqual(fork.state, expected);
  const hg = f.transcript.contexts[0].vars.hg;
  hg.commands[0].g = 2;
  const missing = [];
  fork.on('save:missing', (event) => missing.push(event));
  assert.equal(await fork.save.restore(), false);
  assert.equal(missing.length, 1);
  hg.commands[0].g = 1;
  hg.base = { kind: 'snapshot', g: 0, hash: 'a'.repeat(64) };
  assert.equal(await fork.save.restore(), false);
  assert.equal(missing.length, 2);
});

test('snapshot index is written last, rejects oversized saves and checks rollback positions', async () => {
  const f = fixture();
  const def = definition();
  def.commands.fill = { description: 'Synthetic snapshot payload', schema: noArgs,
    apply(state) { state.large = '港'.repeat(70000); return []; } };
  f.transcript.messages = [{ id: 'before', role: 'user', complete: true, replyTo: null }];
  const game = createGame(def, f.sdk, { seed: 'seed' });
  await game.save.checkpoint('before');
  assert.deepEqual(f.writes, ['hg-0', 'hg-meta']);
  const previous = structuredClone(f.stored.get('hg-meta'));
  f.transcript.messages.push({ id: 'after', role: 'ai', complete: true, replyTo: 'before' });
  game.dispatch(tool, { by: 2 });
  const set = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    if (key === 'hg-1') throw new Error('host refused write');
    return set(key, value);
  };
  assert.deepEqual(await game.save.checkpoint('partial'), { ok: false, reason: 'denied' });
  assert.deepEqual(f.stored.get('hg-meta'), previous);
  f.sdk.save.set = set;
  await game.save.checkpoint('after');
  const after = game.save.slots().find((slot) => slot.label === 'after').slot;
  game.dispatch('fill', {});
  assert.deepEqual(await game.save.checkpoint('huge'), { ok: false, reason: 'over-budget' });
  f.transcript.messages.pop();
  assert.equal(await game.save.restore(after), false);
  assert.equal(await game.save.restore(), true);
  assert.equal(game.state.value, 0);
});

test('version migration is explicit and unavailable negotiated capabilities prevent paid work', async () => {
  const f = fixture();
  const v1 = createGame(definition(), f.sdk, { seed: 'v1' });
  v1.dispatch(tool, { by: 42 });
  await v1.save.checkpoint();
  const v2 = createGame(definition({ saveVersion: 2, migrate: (from, state) => ({ ...state, migrated: from }) }), f.sdk);
  assert.equal(await v2.save.restore(), true);
  assert.deepEqual(v2.state, { seed: 'v1', value: 42, migrated: 1 });
  f.sdk.capabilities = () => ({ contexts: false });
  const missing = [];
  const unsupported = createGame(definition({ requires: ['contexts'] }), f.sdk);
  unsupported.on('capability:missing', (event) => missing.push(event));
  const planned = await unsupported.turn.plan(planSteps);
  assert.equal(planned.steps[0].ok, false);
  assert.equal(f.calls.some(([kind]) => kind === 'run' || kind === 'open'), false);
  assert.ok(missing.some((event) => event.capability === 'contexts'));
});

test('confirmed pre-send denial is zero charge, while an ambiguous transport never says free', async () => {
  for (const [error, expectedStatus, expectedCharge] of [['UNAUTHORIZED', 'failed', 0], ['NETWORK', 'unknown', null]]) {
    const f = fixture();
    f.sdk.message.send = async () => { throw Object.assign(new Error('Denied'), { code: error }); };
    const game = createGame(definition(), f.sdk);
    const result = await game.turn.run(await game.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
    assert.equal(result.rows[0].status, expectedStatus);
    assert.equal(result.rows[0].charged, expectedCharge);
    assert.equal(result.rows[0].channel, 'main');
    assert.equal(result.rows[0].delivery, expectedCharge === 0 ? 'not_sent' : 'unknown');
    assert.equal(result.rows[0].error, expectedCharge === 0 ? 'main_not_sent' : 'send_failed');
  }
});

test('explicit cancellation retires an unknown main operation without a second send', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk, { mainReplyTimeoutMs: 15 });
  const result = await game.turn.run(await game.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
  assert.equal(result.rows[0].status, 'unknown');
  await game.turn.cancel();
  assert.equal(game.turn.pending(), null);
  assert.equal(await game.turn.resume(), null);
  assert.equal(f.calls.filter(([kind]) => kind === 'send').length, 1);
});

test('repair and late denial use the confirmed budget and keep adopted game history', async () => {
  const f = fixture();
  const run = f.sdk.context.run;
  f.sdk.context.run = async (...args) => { await run(...args); return model(0); };
  const game = createGame(definition(), f.sdk);
  const result = await game.turn.run(await game.turn.plan([...planSteps, ...planSteps]), { maxCharge: 5 });
  assert.deepEqual(result.rows.map((row) => row.status), ['failed', 'fallback', 'stopped']);
  assert.equal(result.charged, 4);
  const runs = f.calls.filter(([kind]) => kind === 'run');
  assert.equal(runs.length, 2);
  assert.notEqual(runs[0][3].idempotencyKey, runs[1][3].idempotencyKey);
  assert.deepEqual(runs[1][2], f.calls.filter(([kind]) => kind === 'quote')[1][2]);
  assert.equal(game.state.value, 1);
});

test('portable browser bundle exposes the same deterministic API and does not need runtime imports', async () => {
  const built = await import('../components/game-core/dist/index.mjs');
  const def = definition();
  const game = built.createGame(def, {}, { seed: 'bundle-match' });
  game.dispatch('roll', {});
  const source = createGame(def, {}, { seed: 'bundle-match' });
  source.dispatch('roll', {});
  assert.equal(await built.hashState(game.state), await hashState(source.state));
});

test('cancelling after journaling and before SDK start cannot begin a paid context', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const set = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    await set(key, value);
    if (key === 'hg-pending' && value.inFlight?.channel === 'context' && f.calls.every(([kind]) => kind !== 'run')) {
      await game.turn.cancel();
    }
  };
  const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 0);
  assert.equal(result.charged, 0);
  assert.equal(game.state.value, 0);
});

test('failed replacement never invalidates a snapshot still referenced by hg-meta', async () => {
  const f = fixture();
  const def = definition({ initial: (seed) => ({ seed, value: 0, pad: 'x'.repeat(145000) }) });
  const game = createGame(def, f.sdk, { seed: 'large' });
  assert.equal((await game.save.checkpoint('first')).ok, true);
  game.dispatch(tool, { by: 1 });
  assert.equal((await game.save.checkpoint('second')).ok, true);
  const indexed = game.save.slots();
  const set = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    if (key === 'hg-meta') throw new Error('metadata unavailable');
    await set(key, value);
  };
  game.dispatch(tool, { by: 2 });
  assert.equal((await game.save.checkpoint('third')).ok, false);
  assert.deepEqual(game.save.slots(), indexed);
  for (const row of indexed) assert.equal(await game.save.restore(row.slot), true);
});

test('switching to an empty conversation prevents the previous route from being saved or played', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk, { seed: 'route-a' });
  game.dispatch(tool, { by: 7 });
  await game.save.checkpoint();
  const missing = new Promise((resolve) => game.on('save:missing', resolve));
  f.transcript.id = 'empty';
  f.emit('conversation:switch', {});
  assert.equal(game.dispatch(tool, { by: 3 }).ok, false);
  await missing;
  assert.equal(game.dispatch(tool, { by: 3 }).ok, false);
  assert.deepEqual(await game.save.checkpoint(), { ok: false, reason: 'denied' });
  await assert.rejects(game.turn.plan(planSteps), /restore|new game/i);
  assert.equal(game.save.startNew('route-b'), true);
  assert.deepEqual(game.state, { seed: 'route-b', value: 0 });
  assert.equal((await game.save.checkpoint()).ok, true);
});

test('relay media retries once and exposes a deterministic relay error when it remains missing', async () => {
  const original = { Image: globalThis.Image, location: globalThis.location, fetch: globalThis.fetch };
  const addresses = [];
  class SyntheticImage extends EventTarget {
    set src(address) {
      addresses.push(address);
      queueMicrotask(() => this.dispatchEvent(new Event('error')));
    }
    removeAttribute() {}
  }
  globalThis.Image = SyntheticImage;
  globalThis.location = { origin: 'https://c123.example.test' };
  globalThis.fetch = async (address) => {
    addresses.push(address);
    return new Response('{"error":{"code":"source_missing"}}', {
      status: 404, headers: { 'X-HR-Relay-Error': 'source_missing' },
    });
  };
  try {
    const hash = 'b'.repeat(64);
    const base = '/gh/fixture/assets/' + 'a'.repeat(40);
    const path = base + '/map.webp?h=' + hash + '&n=42&s=' + 'a'.repeat(43);
    const game = createGame(definition(), {}, {
      assetManifest: { version: 1, assets: { map: { path: 'map.webp', group: 'start', kind: 'image', url: path,
        bytes: 42, sha256: hash, aiGenerated: false } } },
    });
    const events = [];
    game.on('asset:fallback', (event) => events.push(event.type));
    game.on('asset:missing', (event) => events.push(event.code));
    await assert.rejects(game.assets.preload('start'), /source_missing/);
    assert.equal(addresses.length, 3);
    assert.equal(new URL(addresses[0]).searchParams.has('relay'), false);
    assert.equal(new URL(addresses[1]).searchParams.get('relay'), '1');
    assert.equal(addresses[2], addresses[1]);
    assert.equal(game.assets.url('map'), addresses[1]);
    assert.deepEqual(events, ['asset:fallback', 'source_missing']);
  } finally {
    for (const [key, prior] of Object.entries(original)) {
      if (prior === undefined) delete globalThis[key];
      else globalThis[key] = prior;
    }
  }
});

test('cancelling a submitted unsettled call prevents in-page reconciliation', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const run = f.sdk.context.run;
  f.sdk.context.run = async (...args) => {
    await run(...args);
    if (f.calls.filter(([kind]) => kind === 'run').length === 1) await game.turn.cancel();
    return { ...model(), settled: false };
  };
  const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(result.rows[0].status, 'unknown');
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
  assert.equal(game.state.value, 0);
});

test('a crash after persisting a budget stop cannot send the next step on resume', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const goodQuote = f.sdk.context.quote;
  f.sdk.context.quote = async () => ({ ...quote, maxCharge: 6 });
  const set = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    await set(key, value);
    if (key === 'hg-pending' && value.completed && value.rows[0]?.error === 'budget_exceeded') {
      throw new Error('simulated browser loss');
    }
  };
  await assert.rejects(game.turn.run(await game.turn.plan([...planSteps, ...planSteps]), { maxCharge: 3 }), /browser loss/);
  f.sdk.save.set = set;
  f.sdk.context.quote = goodQuote;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
});

test('confirmed batch denial clears the paid intent and requires fresh player confirmation', async () => {
  const f = fixture();
  const open = f.sdk.batch.open;
  f.sdk.batch.open = async () => { throw Object.assign(new Error('Insufficient credits'), { code: 'INSUFFICIENT' }); };
  const game = createGame(definition(), f.sdk);
  const steps = [];
  game.on('turn:step', row => steps.push(row));
  const denied = await game.turn.plan(planSteps);
  await assert.rejects(game.turn.run(denied, { maxCharge: 3 }), { code: 'INSUFFICIENT' });
  assert.deepEqual(steps.map(({ status, charged, error }) => ({ status, charged, error })),
    [{ status: 'stopped', charged: 0, error: 'INSUFFICIENT' }]);
  assert.equal(f.stored.has('hg-pending'), false);
  f.sdk.batch.open = open;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.some(([kind]) => kind === 'open' || kind === 'run'), false);
  await reopened.turn.run(await reopened.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
});

test('an ambiguous batch open cannot start a model call after reopen', async () => {
  const f = fixture();
  const open = f.sdk.batch.open;
  let key;
  f.sdk.batch.open = async (options) => {
    key = options.idempotencyKey;
    throw Object.assign(new Error('Connection lost after opening'), { code: 'NETWORK' });
  };
  const game = createGame(definition(), f.sdk);
  await assert.rejects(game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 }), { code: 'NETWORK' });
  f.sdk.batch.open = open;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.some(([kind]) => kind === 'open' || kind === 'run'), false);
  await reopened.turn.run(await reopened.turn.plan(planSteps), { maxCharge: 3 });
  assert.notEqual(f.calls.find(([kind]) => kind === 'open')[1].idempotencyKey, key);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
});

test('a context admission denial is never sent again after step progress fails to save', async () => {
  const f = fixture();
  const write = f.sdk.save.set;
  const run = f.sdk.context.run;
  f.sdk.save.set = async (key, value) => {
    if (key === 'hg-pending' && value.offset === 1) throw new Error('Progress write interrupted');
    await write(key, value);
  };
  let rejectedCalls = 0;
  f.sdk.context.run = async () => {
    rejectedCalls++;
    throw Object.assign(new Error('Insufficient credits'), { code: 'INSUFFICIENT' });
  };
  const game = createGame(definition(), f.sdk);
  await assert.rejects(game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 }), /Progress write interrupted/);
  assert.equal(rejectedCalls, 1);
  f.sdk.save.set = write;
  f.sdk.context.run = run;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 0);
  await reopened.turn.run(await reopened.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
});

test('a context denial whose receipt cannot be saved closes the batch and retires the old intent', async () => {
  const f = fixture();
  const write = f.sdk.save.set;
  const run = f.sdk.context.run;
  f.sdk.save.set = async (key, value) => {
    if (key === 'hg-pending' && value.completed && value.contextAdmissionError) throw new Error('Receipt could not be saved');
    await write(key, value);
  };
  let deniedCalls = 0;
  f.sdk.context.run = async () => {
    deniedCalls++;
    throw Object.assign(new Error('Insufficient credits'), { code: 'INSUFFICIENT' });
  };
  const first = createGame(definition(), f.sdk);
  await assert.rejects(first.turn.run(await first.turn.plan(planSteps), { maxCharge: 3 }), /Receipt could not be saved/);
  assert.equal(deniedCalls, 1);
  assert.deepEqual(f.calls.filter(([kind]) => kind === 'close'), [['close', 'batch']]);
  assert.equal(f.stored.has('hg-pending'), false);
  f.sdk.save.set = write;
  f.sdk.context.run = run;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
  await reopened.turn.run(await reopened.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
});

test('pending exposes all three journal states without writing, quoting or sending', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const states = [];
  const check = () => {
    const count = f.calls.length + f.writes.length;
    states.push(game.turn.pending());
    assert.equal(f.calls.length + f.writes.length, count);
  };
  const open = f.sdk.batch.open;
  const run = f.sdk.context.run;
  const close = f.sdk.batch.close;
  f.sdk.batch.open = async (...args) => { check(); return open(...args); };
  f.sdk.context.run = async (...args) => { check(); return run(...args); };
  f.sdk.batch.close = async (...args) => { check(); return close(...args); };
  check();
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  check();
  assert.deepEqual(states, [null, ...['not-sent', 'in-flight', 'finished'].map(state => ({ step: 'resolve', channel: 'context', state })), null]);
});

test('three paid steps use two actual saves per step and restore the last committed state', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  for (let step = 0; step < 3; step++) {
    const before = f.writes.length;
    const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
    assert.equal(result.charged, 2);
    assert.deepEqual(f.writes.slice(before), ['hg-pending', 'hg-pending']);
  }
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.save.restore(), true);
  assert.equal(reopened.state.value, 6);
  assert.equal(reopened.turn.pending(), null);
});

test('a completed checkpoint keeps its original seed and adopted commands available for a context fork', async () => {
  const f = fixture();
  const def = definition();
  const run = f.sdk.context.run;
  f.sdk.context.run = async (...args) => { f.admit(args[1]); return run(...args); };
  const play = async game => game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  const game = createGame(def, f.sdk, { seed: 'chosen-seed' });
  await play(game);
  const reopened = createGame(def, f.sdk);
  assert.equal(await reopened.save.restore(), true);
  await play(reopened);
  const forkSdk = fixture({ transcript: { ...f.transcript, id: 'fork' } }).sdk;
  const fork = createGame(def, forkSdk);
  assert.equal(await fork.save.restore(), true);
  assert.deepEqual(fork.state, { seed: 'chosen-seed', value: 2 });
});

test('a private replay step saves its anchor with the submitted key and sends no private command parameters', async () => {
  const f = fixture();
  const def = definition();
  def.steps.hidden = { ...def.steps.resolve, replay: 'none', vars: () => ({ knows: 'public' }) };
  def.commands.secret = {
    schema: { type: 'object', required: ['role'], properties: { role: { type: 'string' } } },
    apply(state, { role }) { state.secret = role; return []; },
  };
  const game = createGame(def, f.sdk);
  assert.equal(game.dispatch('secret', { role: 'hidden-player-role' }).ok, true);
  const quoted = await game.turn.plan([{ step: 'hidden' }]);
  assert.equal(f.writes.length, 0);
  const run = f.sdk.context.run;
  f.sdk.context.run = async (context, variables, options) => {
    const journal = f.stored.get('hg-pending');
    assert.equal(journal.inFlight.key, options.idempotencyKey);
    assert.equal(journal.frame.machine.state.secret, 'hidden-player-role');
    assert.deepEqual(Object.keys(variables.hg).sort(), ['base', 'execution', 'operation']);
    assert.equal(variables.hg.operation, options.idempotencyKey);
    assert.equal(variables.knows, 'public');
    assert.doesNotMatch(JSON.stringify(variables), /hidden-player-role|commands/);
    return run(context, variables, options);
  };
  await game.turn.run(quoted, { maxCharge: 3 });
  assert.deepEqual(f.writes, ['hg-pending', 'hg-pending']);
  const reopened = createGame(def, f.sdk);
  assert.equal(await reopened.save.restore(), true);
  assert.equal(reopened.state.secret, 'hidden-player-role');
  await reopened.turn.plan(planSteps);
  assert.doesNotMatch(JSON.stringify(f.calls.at(-1)), /hidden-player-role/);
});

test('a direct private step cannot send on the new route after its projection switches conversations', async () => {
  const f = fixture();
  const def = definition();
  def.steps.hidden = { ...def.steps.resolve, replay: 'none', vars: () => {
    f.transcript.id = 'new-route';
    f.emit('conversation:switch', { conversationId: 'new-route' });
    return {};
  } };
  const game = createGame(def, f.sdk);
  assert.equal((await game.ai.call('hidden', null, { batch: 'original-batch' })).status, 'unknown');
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 0);
});

test('a turn in another conversation preserves the original submitted key for recovery', { timeout: 5000 }, async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const run = f.sdk.context.run;
  const debits = new Set();
  const conversations = new Map([['opaque', f.transcript.contexts], ['other', []]]);
  let originalReady = false;
  f.sdk.context.run = async (...args) => {
    const key = args[2].idempotencyKey;
    if (!debits.has(key)) {
      debits.add(key);
      f.admit(args[1]);
    }
    const result = await run(...args);
    return { ...result, settled: f.transcript.id !== 'opaque' || originalReady };
  };
  const switchTo = (conversationId, event) => {
    const restored = nextGameEvent(game, event);
    f.transcript.id = conversationId;
    f.transcript.contexts = conversations.get(conversationId);
    f.emit('conversation:switch', { conversationId });
    return restored;
  };
  const runNew = async () => game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal((await runNew()).rows[0].status, 'unknown');
  const originalKey = f.stored.get('hg-pending').inFlight.key;
  await switchTo('other', 'save:missing');
  assert.equal(game.turn.pending(), null);
  assert.equal(game.save.startNew('other-seed'), true);
  assert.equal((await runNew()).rows[0].status, 'applied');
  assert.equal(f.stored.get('hg-pending').journals.length, 2);
  assert.equal(debits.size, 2);
  const history = f.sdk.history.list;
  let releaseHistory;
  const waitingForHistory = new Promise(resolve => { releaseHistory = resolve; });
  f.sdk.history.list = async (...args) => { await waitingForHistory; return history(...args); };
  const restored = switchTo('opaque', 'state:change');
  assert.equal(game.turn.pending(), null);
  releaseHistory();
  assert.equal((await restored).reason, 'restore');
  assert.deepEqual(game.turn.pending(), { step: 'resolve', channel: 'context', state: 'in-flight' });
  originalReady = true;
  assert.equal((await game.turn.resume()).rows[0].status, 'applied');
  assert.equal(f.calls.filter(([kind]) => kind === 'run').at(-1)[3].idempotencyKey, originalKey);
  assert.equal(game.state.value, 2);
  assert.equal(debits.size, 2);
});

test('two preloaded copies can recover the admitted context without sending the following main step', async () => {
  const first = fixture();
  const def = definition();
  const game = createGame(def, first.sdk, { mainReplyTimeoutMs: 5 });
  let callId;
  first.sdk.context.run = async (_, vars) => {
    callId ??= first.admit(vars);
    return { ...model(), callId, settled: false };
  };
  const priced = await game.turn.plan([...planSteps, { step: 'main' }]);
  assert.equal((await game.turn.run(priced, { maxCharge: 12 })).rows[0].status, 'unknown');
  const originalKey = first.stored.get('hg-pending').inFlight.key;
  const other = fixture({ stored: structuredClone(first.stored), transcript: first.transcript });
  const recoveredKeys = [];
  const sends = [];
  for (const tab of [first, other]) {
    tab.sdk.context.run = async (_, __, options) => { recoveredKeys.push(options.idempotencyKey); return { ...model(), callId }; };
    tab.sdk.message.send = async text => { sends.push(text); };
    const reopened = createGame(def, tab.sdk, { mainReplyTimeoutMs: 5 });
    const result = await reopened.turn.resume();
    assert.equal(reopened.state.value, 2);
    assert.deepEqual(result.rows.map(row => row.status), ['applied', 'stopped']);
    assert.equal(result.rows[1].error, 'confirmation_required');
  }
  assert.deepEqual(recoveredKeys, [originalKey, originalKey]);
  assert.deepEqual(sends, []);
});

test('a second step budget refusal stays stopped when the page closes before the batch close returns', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const quoteStep = f.sdk.context.quote;
  let quotes = 0;
  f.sdk.context.quote = async (...args) => ++quotes === 2 ? { ...quote, maxCharge: 8 } : quoteStep(...args);
  let confirmClose;
  let releaseClose;
  const closing = new Promise(resolve => { confirmClose = resolve; });
  const closed = new Promise(resolve => { releaseClose = resolve; });
  f.sdk.batch.close = async () => { confirmClose(); await closed; };
  const running = game.turn.run(await game.turn.plan([...planSteps, ...planSteps]), { maxCharge: 6 });
  await closing;
  const next = fixture({ stored: structuredClone(f.stored), transcript: f.transcript });
  try {
    const reopened = createGame(definition(), next.sdk);
    assert.equal(await reopened.save.restore(), true);
    await reopened.turn.resume();
    assert.equal(reopened.state.value, 2);
    assert.equal(next.calls.some(([kind]) => ['open', 'quote', 'run'].includes(kind)), false);
    assert.equal(reopened.turn.pending(), null);
    const confirmed = await reopened.turn.plan(planSteps);
    await reopened.turn.run(confirmed, { maxCharge: confirmed.maxCharge });
    assert.equal(next.calls.filter(([kind]) => kind === 'run').length, 1);
  } finally {
    releaseClose();
    await running;
  }
});

test('a stale not-sent journal cannot start the next step after refusal persistence and batch close fail', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const quoteStep = f.sdk.context.quote;
  const write = f.sdk.save.set;
  let quotes = 0;
  f.sdk.context.quote = async (...args) => {
    if (++quotes === 2) throw Object.assign(new Error('Insufficient funds'), { code: 'INSUFFICIENT' });
    return quoteStep(...args);
  };
  f.sdk.save.set = async (key, value) => {
    if (value.completed) throw new Error('Terminal save failed');
    await write(key, value);
  };
  f.sdk.batch.close = async () => { throw Error('Close interrupted'); };
  const priced = await game.turn.plan([...planSteps, ...planSteps]);
  await assert.rejects(game.turn.run(priced, { maxCharge: 6 }), /Terminal save failed/);
  const next = fixture({ stored: structuredClone(f.stored), transcript: f.transcript });
  const reopened = createGame(definition(), next.sdk);
  const result = await reopened.turn.resume();
  assert.deepEqual(result.rows.map(row => row.status), ['applied', 'stopped']);
  assert.equal(result.rows[1].error, 'confirmation_required');
  assert.equal(reopened.state.value, 2);
  assert.equal(next.calls.some(([kind]) => ['open', 'quote', 'run'].includes(kind)), false);
  assert.equal(reopened.turn.pending(), null);
});

test('a recovered invalid reply uses the free fallback without sending a paid repair', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  let callId;
  f.sdk.context.run = async (_, vars) => {
    callId ??= f.admit(vars);
    return { ...model(), callId, settled: false };
  };
  assert.equal((await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 6 })).rows[0].status, 'unknown');
  const key = f.stored.get('hg-pending').inFlight.key;
  const replays = [];
  f.sdk.context.run = async (_, __, options) => { replays.push(options.idempotencyKey); return { ...model(0), callId }; };
  const reopened = createGame(definition(), f.sdk);
  assert.equal((await reopened.turn.resume()).rows.at(-1).status, 'fallback');
  assert.equal(reopened.state.value, 1);
  assert.deepEqual(replays, [key]);
});

test('a reopened page checks for late admission after fencing the batch before it saves a stopped turn', async () => {
  const f = fixture();
  const def = definition();
  const original = createGame(def, f.sdk);
  let announceAttempt;
  let releaseAttempt;
  const started = new Promise(resolve => { announceAttempt = resolve; });
  const admitted = new Promise(resolve => { releaseAttempt = resolve; });
  let callId;
  let originalKey;
  f.sdk.context.run = async (_, vars, options) => {
    originalKey = options.idempotencyKey;
    announceAttempt();
    await admitted;
    callId = f.admit(vars);
    return { ...model(), callId };
  };
  const running = original.turn.run(await original.turn.plan(planSteps), { maxCharge: 3 });
  await started;
  const next = fixture({ stored: structuredClone(f.stored), transcript: f.transcript });
  const write = next.sdk.save.set;
  next.sdk.save.set = async (key, value) => { await write(key, value); f.stored.set(key, structuredClone(value)); };
  next.sdk.batch.close = async () => { releaseAttempt(); await running; };
  const keys = [];
  next.sdk.context.run = async (_, __, options) => { keys.push(options.idempotencyKey); return { ...model(), callId }; };
  try {
    const resumed = createGame(def, next.sdk);
    assert.equal((await resumed.turn.resume()).rows.at(-1).status, 'applied');
    assert.deepEqual(keys, [originalKey]);
    const another = createGame(def, f.sdk);
    assert.equal(await another.save.restore(), true);
    assert.equal(another.state.value, 2);
  } finally {
    releaseAttempt();
    await running;
  }
});

test('late evidence of a later paid step prevents a stale recovery from overwriting its checkpoint', async () => {
  const live = fixture();
  const def = definition();
  const original = createGame(def, live.sdk);
  let announceFirst;
  let finishFirst;
  const started = new Promise(resolve => { announceFirst = resolve; });
  const firstReady = new Promise(resolve => { finishFirst = resolve; });
  let firstCall;
  live.sdk.context.run = async (_, vars) => {
    const callId = live.admit(vars);
    if (!firstCall) {
      firstCall = callId;
      announceFirst();
      await firstReady;
    }
    return { ...model(), callId };
  };
  const running = original.turn.run(await original.turn.plan([...planSteps, ...planSteps]), { maxCharge: 6 });
  await started;
  const stale = fixture({ stored: structuredClone(live.stored), transcript: live.transcript });
  const write = stale.sdk.save.set;
  stale.sdk.save.set = async (key, value) => { await write(key, value); live.stored.set(key, structuredClone(value)); };
  let earlyClose = false;
  stale.sdk.batch.close = async () => { earlyClose = true; };
  stale.sdk.context.run = async (_, __, options) => {
    assert.equal(options.idempotencyKey, stale.stored.get('hg-pending').inFlight.key);
    finishFirst();
    await running;
    return { ...model(), callId: firstCall };
  };
  const recovering = createGame(def, stale.sdk);
  try {
    const result = await recovering.turn.resume();
    assert.equal(result.rows.at(-1).status, 'unknown');
    assert.equal(result.rows.at(-1).error, 'newer_progress');
    const reopened = createGame(def, live.sdk);
    assert.equal(await reopened.save.restore(), true);
    assert.equal(reopened.state.value, 4);
    assert.equal(earlyClose, true);
  } finally {
    finishFirst();
    await running;
  }
});

test('preloaded resume and cancel preserve a newer paid checkpoint across turns and executions', async t => {
  for (const mode of ['same-turn', 'next-turn', 'different-execution', 'next-main']) {
    for (const repair of [0, 1]) await t.test(`${mode}, ${repair} repairs`, async () => {
      const live = fixture();
      const def = definition();
      def.steps.resolve.repair = repair;
      const current = createGame(def, live.sdk);
      let old;
      let firstCall;
      let firstKey;
      live.sdk.context.run = async (_, vars, options) => {
        const callId = live.admit(vars);
        if (!old) {
          old = fixture({ stored: structuredClone(live.stored), transcript: live.transcript });
          firstCall = callId;
          firstKey = options.idempotencyKey;
        }
        return { ...model(), callId };
      };
      const play = async (game, steps) => game.turn.run(await game.turn.plan(steps), { maxCharge: 12 });
      await play(current, mode === 'same-turn' ? [...planSteps, ...planSteps] : planSteps);
      if (mode === 'next-turn') await play(current, planSteps);
      if (mode === 'next-main') {
        live.sdk.message.send = async text => completeMainReply(live, 'new-main', model().toolCall, text);
        await play(current, [{ step: 'main' }]);
      }
      if (mode === 'different-execution') {
        const reopened = createGame(def, live.sdk);
        assert.equal(await reopened.save.restore(), true);
        await play(reopened, planSteps);
        const [first, second] = live.transcript.contexts.map(entry => entry.vars.hg.execution);
        assert.notEqual(first, second);
      }
      const readProgress = async () => {
        const fresh = createGame(def, live.sdk);
        assert.equal(await fresh.save.restore(), true);
        return fresh.state.value;
      };
      assert.equal(await readProgress(), 4);
      const write = old.sdk.save.set;
      old.sdk.save.set = async (key, value) => { await write(key, value); live.stored.set(key, structuredClone(value)); };
      let replays = 0;
      old.sdk.context.run = async (_, __, { idempotencyKey }) => {
        assert.equal(idempotencyKey, firstKey);
        replays++;
        return { ...model(), callId: firstCall };
      };
      const stale = createGame(def, old.sdk);
      if (repair === 0) await stale.save.restore();
      const result = await stale.turn.resume();
      assert.equal(await readProgress(), 4, 'resume must preserve 4');
      const manual = await stale.turn.resume({ manual: true });
      const attention = nextGameEvent(stale, 'turn:needs-attention');
      await stale.turn.cancel();
      assert.equal(await readProgress(), 4, 'cancel must preserve 4');
      assert.equal(result.rows.at(-1).error, 'newer_progress');
      assert.equal(manual.rows.at(-1).error, 'newer_progress');
      assert.equal((await attention).error, 'newer_progress');
      assert.deepEqual(old.writes, []);
      assert.equal(replays, 0);
    });
  }
});

test('cancel closes and rechecks an old batch before a terminal write can replace a later paid result', async () => {
  const live = fixture();
  const def = definition();
  const original = createGame(def, live.sdk);
  let announceFirst;
  let releaseFirst;
  const started = new Promise(resolve => { announceFirst = resolve; });
  const firstReady = new Promise(resolve => { releaseFirst = resolve; });
  let firstCall;
  live.sdk.context.run = async (_, vars) => {
    const callId = live.admit(vars);
    if (!firstCall) {
      firstCall = callId;
      announceFirst();
      await firstReady;
    }
    return { ...model(), callId };
  };
  const running = original.turn.run(await original.turn.plan([...planSteps, ...planSteps]), { maxCharge: 6 });
  await started;
  const stale = fixture({ stored: structuredClone(live.stored), transcript: live.transcript });
  const letOriginalFinish = async () => { releaseFirst(); await running; };
  stale.sdk.batch.close = letOriginalFinish;
  const write = stale.sdk.save.set;
  stale.sdk.save.set = async (key, value) => {
    await letOriginalFinish();
    await write(key, value);
    live.stored.set(key, structuredClone(value));
  };
  const recovering = createGame(def, stale.sdk);
  const attention = nextGameEvent(recovering, 'turn:needs-attention');
  try {
    await recovering.turn.cancel();
    const reopened = createGame(def, live.sdk);
    assert.equal(await reopened.save.restore(), true);
    assert.equal(reopened.state.value, 4);
    assert.equal((await attention).error, 'newer_progress');
    assert.deepEqual(stale.writes, []);
  } finally {
    await letOriginalFinish();
  }
});

test('a disconnected cancel exposes the pending turn until its newer progress can be verified', async () => {
  const f = fixture();
  const def = definition();
  const original = createGame(def, f.sdk);
  let originalCall;
  f.sdk.context.run = async (_, vars) => {
    originalCall ??= f.admit(vars);
    return { ...model(), callId: originalCall, settled: false };
  };
  await original.turn.run(await original.turn.plan(planSteps), { maxCharge: 6 });
  const next = fixture();
  const other = createGame(def, next.sdk);
  next.sdk.context.run = async (_, vars) => ({ ...model(), callId: next.admit(vars) });
  await other.turn.run(await other.turn.plan(planSteps), { maxCharge: 6 });
  const reopened = createGame(def, f.sdk);
  const before = f.writes.length;
  f.sdk.batch.close = async () => { throw Error('Disconnected'); };
  const uncertain = nextGameEvent(reopened, 'turn:needs-attention');
  await reopened.turn.cancel();
  assert.equal((await uncertain).status, 'unknown');
  assert.equal(reopened.turn.pending()?.state, 'in-flight');
  assert.equal(reopened.locked, null);
  assert.equal(f.writes.length, before);
  f.sdk.batch.close = async () => {
    f.admit(next.transcript.contexts[0].vars);
    throw Error('Disconnected');
  };
  await reopened.turn.cancel();
  assert.equal(reopened.locked, 'newer_progress');
  assert.equal(f.writes.length, before);
});

test('main recovery recognizes its recorded player message and its one reply as its own activity', async () => {
  const f = fixture();
  const def = definition();
  const live = createGame(def, f.sdk);
  f.sdk.message.send = async text => completeMainReply(f, 'recorded-main', model().toolCall, text);
  const originalWrite = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    if (value.completed) throw Error('Final write interrupted');
    await originalWrite(key, value);
  };
  await assert.rejects(live.turn.run(await live.turn.plan([{ step: 'main' }]), { maxCharge: 3 }), /Final write interrupted/);
  const journal = f.stored.get('hg-pending');
  journal.inFlight.userId = 'user-recorded-main';
  f.stored.set('hg-pending', journal);
  f.sdk.save.set = originalWrite;
  f.sdk.message.send = async () => assert.fail('A recovery must not send a main message');
  const reopened = createGame(def, f.sdk);
  const result = await reopened.turn.resume();
  assert.equal(result.rows.at(-1).status, 'applied');
  assert.equal(reopened.state.value, 2);
});

test('cancelling a single pending context ignores its own admission and unrelated projection history', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  let callId;
  f.sdk.context.run = async (_, vars) => {
    callId ??= f.admit(vars);
    return { ...model(), callId, settled: false };
  };
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 6 });
  // A direct narration does not generate an operation marker or change the game state.
  f.admit({ hg: { execution: 'direct-narration' } });
  const reopened = createGame(definition(), f.sdk);
  await reopened.turn.cancel();
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.stored.get('hg-pending').completed, true);
});

test('a page locked by newer paid progress stays locked across conversation switches and restores', async () => {
  const old = fixture();
  const def = definition();
  const original = createGame(def, old.sdk);
  old.sdk.context.run = async (_, vars) => ({ ...model(), settled: false, callId: old.admit(vars) });
  await original.turn.run(await original.turn.plan(planSteps), { maxCharge: 6 });
  const pending = old.stored.get('hg-pending');
  const next = fixture();
  const progressed = createGame(def, next.sdk);
  next.sdk.context.run = async (_, vars) => ({ ...model(), callId: next.admit(vars) });
  await progressed.turn.run(await progressed.turn.plan(planSteps), { maxCharge: 6 });
  const nextVars = next.transcript.contexts[0].vars;
  assert.notEqual(nextVars.hg.operation, pending.inFlight.key);
  old.admit(nextVars);
  const page = createGame(def, old.sdk);
  assert.equal(page.locked, null);
  assert.equal((await page.turn.resume()).rows.at(-1).error, 'newer_progress');
  assert.equal(page.locked, 'newer_progress');
  const missing = [];
  page.on('save:missing', event => missing.push(event));
  const callsBefore = old.calls.length;

  const other = fixture({ transcript: { id: 'other', messages: [], contexts: [], revision: '1' } });
  const author = createGame(def, other.sdk);
  assert.equal(author.dispatch(tool, { by: 10 }).ok, true);
  assert.equal((await author.save.checkpoint()).ok, true);
  old.stored.clear();
  for (const [key, value] of other.stored) old.stored.set(key, structuredClone(value));
  old.transcript.id = 'other';
  old.transcript.contexts = [];
  old.emit('conversation:switch', { conversationId: 'other' });
  assert.equal(await page.save.restore(), false);
  old.emit('back');
  assert.equal(page.locked, 'newer_progress');
  assert.equal(page.save.startNew(), false);
  assert.equal(await page.save.import(author.save.export()), false);
  assert.equal(page.dispatch(tool, { by: 1 }).ok, false);
  assert.deepEqual(await page.save.checkpoint(), { ok: false, reason: 'denied' });
  const cached = await page.turn.resume();
  assert.equal(cached.rows.at(-1).error, 'newer_progress');
  assert.deepEqual(await page.turn.resume({ manual: true }), cached);
  await page.turn.cancel();
  assert.deepEqual(missing, []);
  assert.equal(old.calls.length, callsBefore);
  assert.equal(old.writes.length, 1);

  const reloaded = createGame(def, old.sdk);
  assert.equal(reloaded.locked, null);
  assert.equal(await reloaded.save.restore(), true);
  assert.equal(reloaded.state.value, 10);
  assert.equal(reloaded.dispatch(tool, { by: 1 }).ok, true);
});

test('a refusal during reconciliation blocks automatic reopen and allows an explicit same-key check', async () => {
  const f = fixture();
  const def = definition();
  const game = createGame(def, f.sdk);
  let callId;
  f.sdk.context.run = async (_, vars) => {
    callId ??= f.admit(vars);
    return { ...model(), callId, settled: false };
  };
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  const key = f.stored.get('hg-pending').inFlight.key;
  const recoveredKeys = [];
  f.sdk.context.run = async (_, __, options) => {
    recoveredKeys.push(options.idempotencyKey);
    if (recoveredKeys.length === 1) throw Object.assign(new Error('Paused'), { code: 'PAUSED', retryAfter: 5 });
    if (recoveredKeys.length === 2) throw Object.assign(new Error('Busy'), { code: 'BUSY' });
    return { ...model(), callId };
  };
  for (let page = 0; page < 2; page++) {
    const reopened = createGame(def, f.sdk);
    const result = await reopened.turn.resume();
    assert.equal(result.rows.at(-1).status, 'unknown');
    assert.equal(result.rows.at(-1).retryAfter, 5);
    assert.equal(reopened.state.value, 0);
  }
  assert.deepEqual(recoveredKeys, [key]);
  const player = createGame(def, f.sdk);
  const recorded = f.transcript.contexts.splice(0);
  assert.equal((await player.turn.resume({ manual: true })).rows.at(-1).status, 'unknown');
  assert.deepEqual(recoveredKeys, [key]);
  f.transcript.contexts.push(...recorded);
  const refused = await player.turn.resume({ manual: true });
  assert.equal(refused.rows.at(-1).error, 'BUSY');
  assert.equal(refused.rows.at(-1).retryAfter, undefined);
  assert.equal((await player.turn.resume()).rows.at(-1).error, 'BUSY');
  assert.deepEqual(recoveredKeys, [key, key]);
  const result = await player.turn.resume({ manual: true });
  assert.equal(result.rows.at(-1).status, 'applied');
  assert.equal(player.state.value, 2);
  assert.deepEqual(recoveredKeys, [key, key, key]);
});

test('explicit context admission refusals never trigger a second send or a send after reopen', async () => {
  for (const refusal of ['BUSY', 'LIMIT_REACHED', 'CONFLICT', 'PAUSED', 'RATE_LIMITED']) {
    const f = fixture();
    const game = createGame(definition(), f.sdk);
    let attempts = 0;
    f.sdk.context.run = async () => {
      if (++attempts === 1) throw Object.assign(new Error('Request rejected'), { code: refusal, data: { retryAfter: 1.2 } });
      return model();
    };
    const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
    assert.equal(result.rows[0].error, refusal);
    assert.equal(result.rows[0].retryAfter, ['PAUSED', 'RATE_LIMITED'].includes(refusal) ? 2 : undefined);
    const reopened = createGame(definition(), f.sdk);
    await reopened.turn.resume();
    assert.equal(attempts, 1, refusal);
    assert.equal(reopened.state.value, 0);
    assert.equal(reopened.turn.pending(), null);
    const confirmed = await reopened.turn.plan(planSteps);
    await reopened.turn.run(confirmed, { maxCharge: confirmed.maxCharge });
    assert.equal(attempts, 2, refusal);
  }
});

test('quote and batch refusals expose the platform delay without scheduling a later send', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const batchQuote = f.sdk.context.quoteMany;
  const quoteStep = f.sdk.context.quote;
  const batchOpen = f.sdk.batch.open;
  const paused = Object.assign(new Error('Paused'), { code: 'PAUSED', data: { retryAfter: 17 } });
  f.sdk.context.quoteMany = async () => { throw paused; };
  const unavailable = await game.turn.plan(planSteps);
  assert.deepEqual(unavailable.steps[0], { step: 'resolve', channel: 'context', ok: false,
    code: 'PAUSED', retryAfter: 17, expectedCharge: null });
  f.sdk.context.quoteMany = batchQuote;
  f.sdk.batch.open = async () => { throw paused; };
  const stopped = nextGameEvent(game, 'turn:step');
  await assert.rejects(game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 }), { code: 'PAUSED' });
  assert.equal((await stopped).retryAfter, 17);
  assert.deepEqual(f.writes, []);
  f.sdk.batch.open = batchOpen;
  f.sdk.context.quote = async () => { throw paused; };
  const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(result.rows[0].status, 'stopped');
  assert.equal(result.rows[0].retryAfter, 17);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
  assert.equal(await game.turn.resume(), null);
  f.sdk.context.quote = quoteStep;
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
});

test('direct narration surfaces a rate limit after one call even when a delay is available', async () => {
  const f = fixture();
  const limited = Object.assign(new Error('Rate limited'), { code: 'RATE_LIMITED', data: { retryAfter: 0.001 } });
  let attempts = 0;
  f.sdk.context.run = async () => { attempts++; throw limited; };
  const game = createGame(definition(), f.sdk);
  await assert.rejects(game.ai.narrate('turn', {}), limited);
  assert.equal(attempts, 1);
});

test('a failed denial receipt and failed batch close leave earlier paid state without a new debit', async () => {
  const f = fixture();
  const write = f.sdk.save.set;
  const debits = new Set();
  let hasFunds = false;
  f.sdk.batch.close = async () => { throw Object.assign(new Error('Batch close lost'), { code: 'NETWORK' }); };
  f.sdk.save.set = async (key, value) => {
    if (value.completed && value.contextAdmissionError) throw new Error('Denial receipt failed');
    await write(key, value);
  };
  let attempts = 0;
  f.sdk.context.run = async (_, vars, options) => {
    attempts++;
    if (debits.has(options.idempotencyKey)) return model();
    if (debits.size && !hasFunds) throw Object.assign(new Error('Insufficient funds'), { code: 'INSUFFICIENT' });
    debits.add(options.idempotencyKey);
    f.admit(vars);
    return model();
  };
  const game = createGame(definition(), f.sdk);
  const quoted = await game.turn.plan([...planSteps, ...planSteps]);
  await assert.rejects(game.turn.run(quoted, { maxCharge: 6 }), /Denial receipt failed/);
  assert.equal(game.state.value, 2);
  assert.equal(debits.size, 1);
  hasFunds = true;
  const refused = f.stored.get('hg-pending').inFlight;
  // A direct author call with the same game facts must not be mistaken for admission of the refused step.
  const { hg, ...facts } = refused.vars;
  await game.ai.narrate(refused.context, facts);
  const otherEntry = f.transcript.contexts.at(-1);
  assert.equal(otherEntry.vars.hg.operation, undefined);
  assert.deepEqual({ ...otherEntry.vars, hg: { ...otherEntry.vars.hg, operation: hg.operation } }, refused.vars);
  const reopened = createGame(definition(), f.sdk);
  await reopened.turn.resume();
  assert.equal(reopened.state.value, 2);
  assert.equal(debits.size, 2);
  assert.equal(attempts, 3);
});

test('quoted limits reserve budget for configured repairs, and the estimate still counts one call', async () => {
  const f = fixture();
  const def = definition();
  def.steps.noRepair = { ...def.steps.resolve, repair: 0 };
  def.steps.twoRepairs = { ...def.steps.resolve, repair: 2 };
  const game = createGame(def, f.sdk);
  const result = await game.turn.plan([{ step: 'noRepair' }, { step: 'twoRepairs' }]);
  assert.equal(result.maxCharge, 12);
  assert.equal(result.expectedCharge, 4);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 0);
  const run = f.sdk.context.run;
  let attempts = 0;
  f.sdk.context.run = async (...args) => { await run(...args); return ++attempts === 1 ? model(0) : model(); };
  const repairQuote = await game.turn.plan(planSteps);
  const repaired = await game.turn.run(repairQuote, { maxCharge: repairQuote.maxCharge });
  assert.equal(attempts, 2);
  assert.equal(repaired.charged, 4);
  assert.equal(repaired.rows.at(-1).status, 'applied');
  assert.deepEqual(f.writes, ['hg-pending', 'hg-pending', 'hg-pending']);
});

test('each paid repair adds exactly one write and is durable before its own submission', async () => {
  const f = fixture();
  const def = definition();
  def.steps.resolve.repair = 2;
  const submitted = [];
  f.sdk.context.run = async (_, vars, options) => {
    const journal = f.stored.get('hg-pending');
    assert.equal(journal.inFlight.key, options.idempotencyKey);
    assert.equal(journal.inFlight.key, vars.hg.operation);
    assert.equal(f.writes.length, submitted.length + 1);
    submitted.push(options.idempotencyKey);
    return model(submitted.length === 3 ? 2 : 0);
  };
  const game = createGame(def, f.sdk);
  const priced = await game.turn.plan(planSteps);
  const result = await game.turn.run(priced, { maxCharge: priced.maxCharge });
  assert.equal(new Set(submitted).size, 3);
  assert.deepEqual(result.rows.map(row => row.status), ['failed', 'failed', 'applied']);
  assert.deepEqual(f.writes, ['hg-pending', 'hg-pending', 'hg-pending', 'hg-pending']);
  assert.equal(f.stored.get('hg-pending').completed, true);
});

test('a smaller repair budget uses the local fallback without sending a second call', async () => {
  const f = fixture();
  f.sdk.context.run = async (...args) => { f.calls.push(['run', ...args]); return { ...model(), toolCall: null }; };
  const game = createGame(definition(), f.sdk);
  const priced = await game.turn.plan(planSteps);
  assert.equal(priced.maxCharge, 6);
  const result = await game.turn.run(priced, { maxCharge: 3 });
  assert.equal(result.charged, 2);
  assert.deepEqual(result.rows.map(({ status, charged, error }) => ({ status, charged, error })), [
    { status: 'failed', charged: 2, error: 'invalid_tool_output' },
    { status: 'fallback', charged: 0, error: 'budget_exceeded' },
  ]);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
  assert.equal(f.writes.length, 2);
  assert.equal(game.state.value, 1);
});

test('a full journal never evicts a paid checkpoint from a different conversation', { timeout: 5000 }, async () => {
  const f = fixture();
  const def = definition({ initial: seed => ({ seed, value: 0, data: 'a'.repeat(36000) }) });
  const game = createGame(def, f.sdk);
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  const missing = nextGameEvent(game, 'save:missing');
  f.transcript.id = 'other';
  f.emit('conversation:switch', { conversationId: 'other' });
  await missing;
  assert.equal(game.save.startNew(), true);
  await assert.rejects(game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 }), /storage budget/);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
  assert.equal(f.calls.filter(([kind]) => kind === 'open').length, 2);
  assert.equal(f.calls.filter(([kind]) => kind === 'close').length, 2);
  assert.equal(f.writes.length, 2);
  f.transcript.id = 'opaque';
  const reopened = createGame(def, f.sdk);
  assert.equal(await reopened.save.restore(), true);
  assert.equal(reopened.state.value, 2);
});

test('switching conversations during the first journal write prevents the first paid call', async () => {
  const f = fixture();
  const write = f.sdk.save.set;
  f.sdk.save.set = async (key, value) => {
    if (key === 'hg-pending' && !value.completed) {
      f.transcript.id = 'second';
      f.emit('conversation:switch', { conversationId: 'second' });
    }
    await write(key, value);
  };
  const game = createGame(definition(), f.sdk);
  await assert.rejects(game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 }), /Conversation changed/);
  assert.equal(f.calls.filter(([kind]) => kind === 'open').length, 1);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
  f.sdk.save.set = write;
  f.transcript.id = 'opaque';
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.save.restore(), true);
  assert.equal(reopened.turn.pending(), null);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.some(([kind]) => kind === 'run'), false);
});

test('resuming a terminal journal without a batch never opens one', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  f.sdk.context.run = async () => ({ status: 'complete', settled: false, charged: 0 });
  await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  const pending = f.stored.get('hg-pending');
  pending.offset = pending.steps.length;
  pending.stopReason = 'cancelled';
  pending.batch = null;
  pending.inFlight = null;
  f.stored.set('hg-pending', pending);
  f.sdk.batch.open = async () => assert.fail('Cannot open a batch for a terminal journal');
  const reopened = createGame(definition(), f.sdk);
  assert.deepEqual(await reopened.turn.resume(), { rows: [], charged: 0 });
  assert.equal(reopened.turn.pending(), null);
});

test('truncating a previously adopted context anchor invalidates the pending turn', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const run = f.sdk.context.run;
  let first = true;
  f.sdk.context.run = async (...args) => {
    await run(...args);
    if (first) {
      first = false;
      f.transcript.contexts.push({ seq: 1, callId: 'context-1', role: 'assistant' });
      return { ...model(), callId: 'context-1' };
    }
    return { ...model(), settled: false };
  };
  const result = await game.turn.run(await game.turn.plan([...planSteps, ...planSteps]), { maxCharge: 9 });
  assert.deepEqual(result.rows.map((row) => row.status), ['applied', 'unknown']);
  const before = f.calls.filter(([kind]) => kind === 'run').length;
  f.transcript.contexts.length = 0;
  f.sdk.context.run = run;
  const reopened = createGame(definition(), f.sdk);
  assert.equal(await reopened.turn.resume(), null);
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, before);
  assert.equal(reopened.state.value, 0);
});

test('retry quote restores the confirmed-not-sent step input and never sends by itself', async () => {
  const f = fixture();
  let status = 'UNAUTHORIZED';
  f.sdk.message.send = async (text) => {
    f.calls.push(['main.attempt', text]);
    throw Object.assign(new Error('Denied'), { code: status });
  };
  const def = definition();
  def.steps.main.text = (_, input) => input.text;
  const game = createGame(def, f.sdk);
  const original = await game.turn.plan([{ step: 'main', input: { text: 'original step input' }, instance: 'same-instance' }]);
  await game.turn.run(original, { maxCharge: 5 });
  const retry = await game.turn.retryQuote();
  assert.notEqual(retry.id, original.id);
  assert.deepEqual(f.calls.filter(([kind]) => kind === 'main.attempt').map(([, text]) => text), ['original step input']);
  status = 'NETWORK';
  await game.turn.run(retry, { maxCharge: 5 });
  assert.deepEqual(f.calls.filter(([kind]) => kind === 'main.attempt').map(([, text]) => text),
    ['original step input', 'original step input']);
  await assert.rejects(game.turn.retryQuote(), /confirmed as unsent/);
});

test('an acknowledged cancelled attempt stays unknown after reload without another SDK invocation', async () => {
  const f = fixture();
  const game = createGame(definition(), f.sdk);
  const run = f.sdk.context.run;
  f.sdk.context.run = async (...args) => {
    await run(...args);
    await game.turn.cancel();
    throw Object.assign(new Error('Connection dropped before admission could be confirmed'), { code: 'NETWORK' });
  };
  const result = await game.turn.run(await game.turn.plan(planSteps), { maxCharge: 3 });
  assert.equal(result.rows.at(-1).status, 'unknown');
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
  f.sdk.context.run = run;
  const reopened = createGame(definition(), f.sdk);
  assert.equal((await reopened.turn.resume()).rows.at(-1).status, 'unknown');
  assert.equal(f.calls.filter(([kind]) => kind === 'run').length, 1);
  assert.equal(reopened.state.value, 0);
});

// official/game-barrier reads exactly these events. B1: an unsent main row as
// turn:step, then turn:done, after which retryQuote works. B2: turn:needs-attention
// on the main channel. Change them only together with the barrier.
test('main-chat outcomes reach the barrier as the events it listens to', async () => {
  const f = fixture();
  f.sdk.message.send = async () => { throw Object.assign(new Error('Denied'), { code: 'UNAUTHORIZED' }); };
  const game = createGame(definition(), f.sdk);
  const seen = [];
  game.on('turn:step', (e) => seen.push(['step', e.channel, e.delivery, e.charged, e.settled]));
  game.on('turn:done', () => seen.push(['done']));
  game.on('turn:needs-attention', (e) => seen.push(['attention', e.channel]));
  await game.turn.run(await game.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
  assert.deepEqual(seen, [['step', 'main', 'not_sent', 0, true], ['done']]);
  const again = await game.turn.retryQuote();
  assert.equal(again.steps[0].ok, true);

  const g = fixture();
  g.sdk.message.send = async () => { throw Object.assign(new Error('Lost'), { code: 'NETWORK' }); };
  const unsure = createGame(definition(), g.sdk);
  const events = [];
  unsure.on('turn:needs-attention', (e) => events.push([e.channel, e.delivery, e.charged]));
  await unsure.turn.run(await unsure.turn.plan([{ step: 'main' }]), { maxCharge: 10 });
  assert.deepEqual(events, [['main', 'unknown', null]]);
});
