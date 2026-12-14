import assert from 'node:assert/strict';
import { completeMainReply, definition, fixture, model, nextGameEvent, planSteps, tool } from './fixture.mjs';

function failNextHistoryRead(fixture, failures = 1) {
  const list = fixture.sdk.context.list;
  fixture.sdk.context.list = async () => {
    if (--failures === 0) fixture.sdk.context.list = list;
    throw Object.assign(new Error('History read failed'), { code: 'NETWORK' });
  };
}

function registerCases(check, { createGame, hashState }) {
  check('batch-denial-reopen', 'confirmed batch denial clears the paid intent and requires fresh player confirmation', async () => {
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

  check('context-denial-reopen', 'a context admission denial is never sent again after step progress fails to save', async () => {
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

  check('two-preloaded-pages', 'two preloaded copies can recover the admitted context without sending the following main step', async () => {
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

  check('two-pages-late-admission', 'a reopened page checks for late admission after fencing the batch before it saves a stopped turn', async () => {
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

  check('later-paid-admission', 'late evidence of a later paid step prevents a stale recovery from overwriting its checkpoint', async () => {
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

  check('newer-checkpoint', 'preloaded resume and cancel preserve a newer paid checkpoint across turns and executions', async t => {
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

  check('cancel-without-history', 'cancel during recovery preserves the newer checkpoint when history is unavailable', async t => {
    for (const outcome of ['unsettled', 'network-error']) {
      for (const failures of [0, 1, 2]) await t.test(`${outcome}, failed reads=${failures}`, async () => {
        const live = fixture();
        const def = definition();
        def.steps.resolve.repair = 0;
        const original = createGame(def, live.sdk);
        let cached;
        let firstCall;
        let firstKey;
        live.sdk.context.run = async (_, vars, { idempotencyKey }) => {
          const callId = live.admit(vars);
          if (!cached) {
            firstCall = callId;
            firstKey = idempotencyKey;
            cached = fixture({ stored: structuredClone(live.stored), transcript: live.transcript });
          }
          return { ...model(), callId };
        };
        const play = () => original.turn.plan(planSteps).then(priced => original.turn.run(priced, { maxCharge: 3 }));
        const restored = async () => {
          const reader = createGame(def, live.sdk);
          assert.equal(await reader.save.restore(), true);
          return reader.state.value;
        };
        await play();
        const stale = createGame(def, cached.sdk);
        const write = cached.sdk.save.set;
        cached.sdk.save.set = async (key, value) => {
          await write(key, value);
          live.stored.set(key, structuredClone(value));
        };
        let lookups = 0;
        cached.sdk.context.run = async (_, __, { idempotencyKey, signal }) => {
          assert.equal(idempotencyKey, firstKey);
          lookups++;
          await play();
          assert.equal(await restored(), 4);
          if (failures) failNextHistoryRead(cached, failures);
          await stale.turn.cancel();
          assert.equal(signal.aborted, true);
          if (outcome === 'network-error') throw Object.assign(new Error('Connection lost'), { code: 'NETWORK' });
          return { ...model(), callId: firstCall, settled: false };
        };
        const result = await stale.turn.resume();
        assert.equal(await restored(), 4);
        assert.deepEqual(cached.writes, []);
        assert.equal(lookups, 1);
        assert.equal(result.rows.at(-1).status, 'unknown');
        assert.equal(result.rows.at(-1).error, failures === 2 ? 'confirmation_unavailable' : 'newer_progress');
        assert.equal(stale.locked, failures === 2 ? null : 'newer_progress');
        if (failures === 2) assert.equal(stale.turn.pending()?.state, 'in-flight');
      });
    }
  });

  check('same-key-settles-during-recovery', 'a terminal result on the original page prevents a stale refusal or cancellation write', async t => {
    for (const outcome of ['PAUSED', 'RATE_LIMITED', 'cancel']) await t.test(outcome, async () => {
      const live = fixture();
      const def = definition();
      let notifyStarted;
      let finish;
      let callId;
      let key;
      const started = new Promise(resolve => { notifyStarted = resolve; });
      const hold = new Promise(resolve => { finish = resolve; });
      live.sdk.context.run = async (_, vars, options) => {
        callId = live.admit(vars);
        key = options.idempotencyKey;
        const assistant = { role: 'assistant', seq: 2, callId, status: 'streaming', settled: false };
        live.transcript.contexts.push(assistant);
        notifyStarted();
        await hold;
        Object.assign(assistant, { status: 'complete', settled: true });
        return { ...model(), callId };
      };
      const original = createGame(def, live.sdk);
      const running = original.turn.run(await original.turn.plan(planSteps), { maxCharge: 6 });
      await started;
      const cached = fixture({ stored: structuredClone(live.stored), transcript: live.transcript });
      const stale = createGame(def, cached.sdk);
      const write = cached.sdk.save.set;
      cached.sdk.save.set = async (storageKey, value) => {
        await write(storageKey, value);
        live.stored.set(storageKey, structuredClone(value));
      };
      const restored = async () => {
        const reader = createGame(def, live.sdk);
        assert.equal(await reader.save.restore(), true);
        return reader.state.value;
      };
      cached.sdk.context.run = async (_, __, options) => {
        assert.equal(options.idempotencyKey, key);
        finish();
        await running;
        assert.equal(await restored(), 2);
        if (outcome === 'cancel') {
          await stale.turn.cancel();
          return { ...model(), callId, settled: false };
        }
        failNextHistoryRead(cached);
        throw Object.assign(new Error(outcome), { code: outcome, retryAfter: 7 });
      };
      try {
        const result = await stale.turn.resume();
        assert.equal(await restored(), 2);
        assert.deepEqual(cached.writes, []);
        assert.equal(result.rows.at(-1).status, 'unknown');
      } finally {
        finish();
        await running;
      }
    });
  });

  check('refusal-with-transient-history-failure', 'a transient read failure cannot lose the manual-only recovery state', async t => {
    for (const reason of ['PAUSED', 'RATE_LIMITED']) await t.test(reason, async () => {
      const f = fixture();
      const def = definition();
      const original = createGame(def, f.sdk);
      let callId;
      f.sdk.context.run = async (_, vars) => {
        callId ??= f.admit(vars);
        return { ...model(), callId, settled: false };
      };
      await original.turn.run(await original.turn.plan(planSteps), { maxCharge: 6 });
      if (reason === 'PAUSED') {
        // A receipt already settled before recovery may still need adoption.
        f.transcript.contexts.push({ role: 'assistant', seq: 2, callId, status: 'complete', settled: true });
      }
      const key = f.stored.get('hg-pending').inFlight.key;
      const checked = [];
      f.sdk.context.run = async (_, __, { idempotencyKey }) => {
        checked.push(idempotencyKey);
        if (checked.length === 1) {
          failNextHistoryRead(f);
          throw Object.assign(new Error(reason), { code: reason, data: { retryAfter: 7 } });
        }
        return { ...model(), callId };
      };
      const refused = await createGame(def, f.sdk).turn.resume();
      assert.equal(refused.rows.at(-1).error, reason);
      assert.equal(refused.rows.at(-1).retryAfter, 7);
      const reopened = createGame(def, f.sdk);
      assert.equal(await reopened.save.restore(), true);
      const automatic = await reopened.turn.resume();
      assert.deepEqual(checked, [key]);
      assert.equal(automatic.rows.at(-1).error, reason);
      assert.equal(reopened.state.value, 0);
      const recovered = await reopened.turn.resume({ manual: true });
      assert.deepEqual(checked, [key, key]);
      assert.equal(recovered.rows.at(-1).status, 'applied');
      assert.equal(reopened.state.value, 2);
      assert.equal(f.calls.filter(([kind]) => kind === 'open').length, 1);
    });
  });

  check('sticky-lock', 'a page locked by newer paid progress stays locked across conversation switches and restores', async () => {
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

  check('manual-original-key', 'a refusal during reconciliation blocks automatic reopen and allows an explicit same-key check', async () => {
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

  check('explicit-refusal-reopen', 'explicit context admission refusals never trigger a second send or a send after reopen', async () => {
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

  check('deterministic-replay', 'two real core replays match each other and the original state hash', async () => {
    const def = definition();
    const seed = 'conformance-replay';
    const game = createGame(def, {}, { seed });
    assert.equal(game.dispatch('move', { by: 3 }, { source: 'player' }).ok, true);
    assert.equal(game.dispatch('roll', {}, { source: 'model' }).ok, true);
    assert.equal(game.dispatch('move', { by: -1 }, { source: 'system' }).ok, true);
    assert.equal(game.log().length, 3);
    const log = structuredClone(game.log());
    const first = createGame(def, {}, { seed });
    const second = createGame(def, {}, { seed });
    const [original, replayA, replayB] = await Promise.all([
      hashState(game.state),
      hashState(first.replay(structuredClone(log))),
      hashState(second.replay(structuredClone(log))),
    ]);
    assert.equal(replayA, original);
    assert.equal(replayB, original);
    assert.equal(replayA, replayB);
  });
}

export function registerRuntimeConformance(test, core) {
  registerCases((id, name, run) => test(`conformance [${id}]: ${name}`, run), core);
}

export async function runRuntimeConformance(core, { caseTimeoutMs = 10_000 } = {}) {
  const cases = [];
  registerCases((id, _, run) => cases.push({ id, run }), core);
  const checks = [];
  for (const { id, run } of cases) {
    let timeout;
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error(`Check timed out after ${caseTimeoutMs} ms`)), caseTimeoutMs);
    });
    const context = {
      async test(name, subcase) {
        try {
          await subcase();
        } catch (cause) {
          throw new Error(`${name}: ${cause.message}`, { cause });
        }
      },
    };
    try {
      await Promise.race([run(context), deadline]);
      checks.push({ id, status: 'passed' });
    } catch (error) {
      checks.push({ id, status: 'failed', message: error.message });
    } finally {
      clearTimeout(timeout);
    }
  }
  return checks;
}
