import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../components/game-core/dist/index.mjs';
import { trpg, verdict, outcomes, LINE_MAX } from '../cards/trpg/game.mjs';

const play = () => createGame(trpg, {}, { seed: 'table' });
const reply = {
  skill: 'wit',
  difficulty: 11,
  ...Object.fromEntries(
    ['great', 'pass', 'miss', 'fumble'].map((k, i) => [
      k,
      { line: k, block: ['wall', 'merchant', 'mist', 'fire'][i] },
    ]),
  ),
};
const seal = (g) => g.dispatch('seal', reply, { source: 'model' });
const move = (g, to) => g.dispatch('move', { to }).ok;

test('a card line longer than a line is kept and cut with an ellipsis, not refused', () => {
  const g = play();
  move(g, 1);
  const long = JSON.parse(JSON.stringify(reply));
  long.great.line = '骰'.repeat(LINE_MAX + 10);
  assert.ok(g.dispatch('seal', long, { source: 'model' }).ok);
  assert.equal(Array.from(g.state.hand.great.line).length, LINE_MAX);
  assert.ok(g.state.hand.great.line.endsWith('…'));
  assert.equal(g.state.hand.pass.line, 'pass');
});

test('first declaration: walk to well, spend one matching sticker, reject forged dice and results', () => {
  const g = play();
  assert.equal(move(g, 0), false);
  assert.equal(move(g, 21), true);
  assert.equal(g.dispatch('sticker', { skill: 'wit' }).ok, true);
  assert.equal(g.dispatch('seal', reply).ok, false);
  for (const bad of [
    { roll: 20 },
    { difficulty: 18 },
    { pass: null },
    { fumble: { line: 'test', block: 'gold' } },
    { miss: undefined },
  ]) {
    assert.equal(
      g.dispatch('seal', JSON.parse(JSON.stringify({ ...reply, ...bad })), { source: 'model' }).ok,
      false,
    );
  }
  assert.ok(seal(g).ok);
  assert.equal(move(g, 22), false);
  assert.equal(g.dispatch('roll', { face: 20 }).ok, false);
  assert.ok(g.dispatch('roll', {}).ok);
  assert.equal(g.state.last.bonus, 3);
  assert.equal(g.state.stickers, 0);
  assert.equal(g.dispatch('roll', {}).ok, false);
  assert.equal(g.state.board[g.state.last.cell], reply[g.state.last.outcome].block);
  assert.equal(g.dispatch('next', {}).ok, true);
  assert.equal(g.dispatch('sticker', { skill: 'wit' }).ok, false);
});

test('local extremes, equality and protection', () => {
  assert.equal(verdict(20, 0, 17, false), 'great');
  assert.equal(verdict(1, 3, 8, false), 'fumble');
  assert.equal(verdict(1, 3, 8, true), 'miss');
  assert.equal(verdict(8, 3, 11, false), 'pass');
  assert.equal(verdict(7, 3, 11, false), 'miss');
});

test('four sealed hands, corner rescue and deterministic replay', () => {
  const g = play();
  for (let i = 1; i <= 4; i++) {
    assert.equal(g.state.act, i);
    assert.ok(seal(g).ok);
    assert.equal(seal(g).ok, false);
    assert.ok(g.dispatch('roll', {}).ok);
    assert.ok(outcomes.includes(g.state.last.outcome));
    assert.equal(g.state.last.hand[g.state.last.outcome].line, g.state.last.outcome);
    if (i === 3) assert.equal(g.state.board[g.state.pos], 'hatch');
    if (i < 4) assert.ok(g.dispatch('next', {}).ok);
  }
  assert.equal(g.state.pos, 7);
  assert.equal(g.state.over, g.state.wins >= 2 ? 'won' : 'lost');
  assert.equal(g.dispatch('next', {}).ok, false);
  assert.equal(seal(g).ok, false);
  assert.deepEqual(g.replay(g.log()), g.state);
});

test('each numbered face settles facing the camera, upright', async () => {
  const T = await import('three');
  const { orient } = await import('../cards/trpg/scene.mjs');
  const points = new T.IcosahedronGeometry(1).attributes.position;
  for (let i = 0; i < 20; i++) {
    const [a, b, c] = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(points, i * 3 + j));
    const q = orient(T, a, b, c);
    const center = a.clone().add(b).add(c).normalize().applyQuaternion(q);
    assert.ok(center.distanceTo(new T.Vector3(0, 0, 1)) < 1e-6);
    assert.ok(c.applyQuaternion(q).y > 0.5 && a.applyQuaternion(q).x < b.applyQuaternion(q).x);
  }
});

test('host sees the declaration and board projection; tool and command agree', async () => {
  const { surface } = await import('../cards/trpg/surface.mjs');
  const { parts, input, schema, sealSchema, duplicates } = await surface();
  assert.deepEqual(schema, sealSchema);
  assert.deepEqual(duplicates, []);
  assert.deepEqual(
    parts.map(([role]) => role),
    ['system', 'user', 'tools'],
  );
  assert.equal(input.at, 'well');
  assert.deepEqual(Object.keys(input).sort(), ['action', 'at', 'hg', 'language', 'previous', 'scene', 'weakness']);
  assert.ok(input.action.includes('鈣片'));
  assert.throws(() => trpg.steps.declare.vars(trpg.initial(), ' '.repeat(50)));
  assert.throws(() => trpg.steps.declare.vars(trpg.initial(), 'x'.repeat(61)));
  if (process.env.TRPG_SURFACE) console.log(parts.map(([k, v]) => [k, v.length]));
});

test('only a fresh, matching declaration may run, never twice', async () => {
  const { offer } = await import('../cards/trpg/quote.mjs');
  let calls = 0;
  const q = {
    steps: [{ ok: true }],
    expectedCharge: 23,
    maxCharge: 82,
    expiresAt: new Date(Date.now() + 5000).toISOString(),
  };
  const g = {
    turn: {
      plan: async () => q,
      run: async (quote, opts) => {
        assert.equal(quote, q);
        assert.equal(opts.maxCharge, 82);
        calls++;
      },
    },
  };
  const a = await offer(g, 'A');
  assert.equal(a.valid('B'), false);
  assert.throws(() => a.run('B'));
  assert.equal(calls, 0);
  const b = await offer(g, 'B');
  assert.equal(b.max, 82);
  await b.run('B');
  assert.throws(() => b.run('B'));
  const c = await offer(g, 'C');
  q.expiresAt = '2000-01-01T00:00:00Z';
  assert.throws(() => c.run('C'));
  assert.equal(calls, 1);
});

test('an unverified paid position blocks local and manual recovery even with a cached turn', async () => {
  const { recover, needsReload } = await import('../cards/trpg/quote.mjs');
  const game = {
    locked: 'progress_unverified',
    turn: { pending: () => ({ step: 'declare' }), resume: () => assert.fail('locked page resumed') },
  };
  assert.equal(needsReload(game), true);
  assert.equal(await recover(game), null);
  assert.equal(await recover(game, { manual: true }), null);
});

for (const scenario of [
  'batch denied', 'context denied', 'lost receipt', 'refused recovery', 'newer progress', 'cancel offline',
  'repair', 'double invalid', 'cap',
])
  test('declaration charges and recovery: ' + scenario, async () => {
    const admitted = ['lost receipt', 'refused recovery', 'newer progress', 'cancel offline'].includes(scenario);
    const crash = scenario === 'context denied' || admitted;
    const repair = ['repair', 'double invalid', 'cap'].includes(scenario);
    const keys = [];
    const entries = [];
    const { offer, recover } = await import('../cards/trpg/quote.mjs');
    const saved = new Map();
    const quote = { expectedCharge: 23, maxCharge: 41, expiresAt: '2099-01-01T00:00:00Z' };
    let funds = false,
      opens = 0,
      runs = 0;
    const sdk = {
      capabilities: () => ({ contexts: true }),
      history: {
        capabilities: () => ({ available: true }),
        list: async () => ({ revision: '1', conversationKey: 'sample', complete: true, items: [] }),
      },
      save: {
        keys: () => [...saved.keys()],
        get: (k) => saved.get(k),
        set: async (k, v) => {
          if (crash && !funds && k === 'hg-pending' && v.offset === 1) throw new Error('journal interrupted');
          saved.set(k, structuredClone(v));
        },
        remove: async (k) => saved.delete(k),
      },
      context: {
        instances: async () => [{ context: 'host', instance: '', source: 'card' }],
        list: async () => ({ entries: structuredClone(entries) }),
        quoteMany: async () => [{ ok: true, quote }],
        quote: async (_, vars) => scenario === 'cap' && vars.hgRepair ? { ...quote, maxCharge: 60 } : quote,
        run: async (_, vars, options) => {
          if (admitted && !keys.length)
            entries.push({ seq: 1, role: 'user', callId: 'accepted', vars: structuredClone(vars) });
          keys.push(options.idempotencyKey);
          runs++;
          if (scenario === 'refused recovery' && runs === 2)
            throw Object.assign(new Error('paused'), { code: 'PAUSED', retryAfter: 7 });
          if (runs === 2 && repair) assert.ok(vars.hgRepair);
          if (scenario === 'context denied' && !funds) throw Object.assign(new Error('declined'), { code: 'INSUFFICIENT' });
          return {
            status: 'complete',
            charged: 23,
            settled: true,
            toolCall: { valid: !repair || (runs === 2 && scenario === 'repair'), name: 'seal', args: reply },
          };
        },
      },
      batch: {
        open: async ({ maxCharge }) => {
          opens++;
          if (repair) assert.equal(maxCharge, 82);
          if (scenario === 'batch denied' && !funds) throw Object.assign(new Error('rejected'), { code: 'INSUFFICIENT' });
          return { batchId: 'sample' };
        },
        close: async () => ({ settled: true }),
      },
    };
    const g = createGame(trpg, sdk);
    const a = await offer(g, 'A');
    if (repair) {
      const result = await a.run('A');
      assert.equal(opens, 1);
      assert.equal(runs, scenario === 'cap' ? 1 : 2);
      assert.equal(new Set(keys).size, runs);
      assert.equal(result.charged, 23 * runs);
      if (scenario === 'cap') {
        assert.equal(result.rows.at(-1).charged, 0);
        assert.equal(result.rows.at(-1).error, 'budget_exceeded');
      }
      assert.equal(g.state.phase, scenario === 'repair' ? 'throw' : 'plan');
      assert.equal(result.rows.at(-1).status, { repair: 'applied', 'double invalid': 'fallback', cap: 'fallback' }[scenario]);
      assert.deepEqual(g.state.report, []);
      return;
    }
    await a.run('A').catch(() => null);
    assert.equal(opens, 1);
    funds = true;
    const contextCalls = [];
    for (const method of Object.keys(sdk.context)) {
      const call = sdk.context[method];
      sdk.context[method] = (...args) => {
        contextCalls.push(method);
        return call(...args);
      };
    }
    const reboot = createGame(trpg, sdk);
    await reboot.save.restore();
    const onOpen = await recover(reboot);
    // A chat without a save is looked at once, read-only; nothing is sent, and one with a save is not read.
    assert.deepEqual(contextCalls.filter((method) => admitted || !['instances', 'list'].includes(method)), []);
    if (admitted) {
      assert.equal(onOpen.charged, null);
      assert.equal(onOpen.rows.at(-1).status, 'unknown');
      assert.ok(reboot.turn.pending());
      assert.deepEqual([opens, runs], [1, 1]);
    }
    if (scenario === 'newer progress' || scenario === 'cancel offline') {
      const { observeTurn } = await import('../cards/trpg/quote.mjs');
      const later = structuredClone(entries[0]);
      later.seq++;
      later.callId = 'later';
      later.vars.hg.operation += ':next';
      const baseline = structuredClone(saved);
      if (scenario === 'cancel offline') {
        let closes = 0;
        sdk.batch.close = async () => {
          if (++closes === 2) entries.push(later);
          throw new Error('offline');
        };
        const attempt = () => observeTurn(reboot, () => reboot.turn.cancel());
        const first = await attempt();
        assert.equal(first.locked, null);
        assert.equal(first.pending, true);
        assert.equal(reboot.locked, null);
        // The second close also fails, but the core's final read now sees the later turn.
        assert.equal((await attempt()).locked, 'newer_progress');
        assert.equal(reboot.locked, 'newer_progress');
        assert.equal(closes, 2);
        assert.deepEqual(saved, baseline);
        assert.deepEqual([opens, runs], [1, 1]);
        return;
      }
      entries.push(later);
      for (const op of [game => recover(game, { manual: true }), game => game.turn.cancel()]) {
        contextCalls.length = 0;
        const stale = createGame(trpg, sdk);
        await stale.save.restore();
        assert.equal((await recover(stale)).charged, null);
        assert.deepEqual(contextCalls, []);
        assert.equal(stale.locked, null);
        const outcome = await observeTurn(stale, () => op(stale));
        assert.equal(outcome.locked, 'newer_progress');
        assert.equal(await stale.save.restore(), false);
        const rebuilt = await observeTurn(stale, () => recover(stale));
        assert.equal(rebuilt.locked, 'newer_progress');
        assert.equal(rebuilt.result, null);
        assert.equal(stale.save.startNew(), false);
        assert.deepEqual(saved, baseline);
        assert.deepEqual([opens, runs], [1, 1]);
      }
      return;
    }
    const result = admitted ? await recover(reboot, { manual: true }) : onOpen;
    if (scenario === 'refused recovery') {
      assert.equal(result.rows.at(-1).status, 'unknown');
      assert.equal(result.rows.at(-1).retryAfter, 7);
      contextCalls.length = 0;
      const reopened = createGame(trpg, sdk);
      await reopened.save.restore();
      assert.equal((await recover(reopened)).rows.at(-1).status, 'unknown');
      assert.deepEqual(contextCalls, []);
      assert.equal(runs, 2);
      const [admission] = entries.splice(0);
      assert.equal((await recover(reopened, { manual: true })).rows.at(-1).status, 'unknown');
      assert.equal(runs, 2);
      entries.push(admission);
      assert.equal((await recover(reopened, { manual: true })).charged, 23);
      assert.equal(reopened.state.phase, 'throw');
      assert.equal(await recover(reopened, { manual: true }), null);
      assert.deepEqual([opens, runs, new Set(keys).size], [1, 3, 1]);
      return;
    }
    if (scenario === 'lost receipt') {
      assert.equal(result.charged, 23);
      assert.equal(reboot.state.phase, 'throw');
      assert.equal(opens, 1);
      assert.equal(keys.length, 2);
      assert.ok(keys[0]);
      assert.equal(keys[0], keys[1]);
      assert.equal(await recover(reboot), null);
      const { openBoard } = await import('../cards/trpg/quote.mjs');
      const history = sdk.history.list;
      sdk.history.list = async () => { throw new Error('offline'); };
      const offline = createGame(trpg, sdk);
      const before = structuredClone(saved);
      await openBoard(offline, { whenPlayable: async () => {}, restoreOffered: true }, () => true);
      assert.deepEqual(saved, before);
      sdk.history.list = history;
      assert.equal(await offline.save.restore(), true);
      assert.equal(offline.state.phase, 'throw');
      assert.equal(runs, 2);
      return;
    }
    assert.deepEqual([runs, opens], [Number(crash), 1]);
    assert.equal(result, null);
    assert.equal(reboot.turn.pending(), null);
    const b = await offer(reboot, 'B');
    assert.equal((await b.run('B')).charged, 23);
    assert.deepEqual([runs, opens], [Number(crash) + 1, 2]);
  });

test('one-shot terrain changes the next check and consumables do not respawn', () => {
  const g = play();
  assert.equal(move(g, 23), true);
  assert.equal(g.state.stickers, 2);
  assert.equal(move(g, 22), true);
  assert.equal(move(g, 23), true);
  assert.equal(g.state.stickers, 2);
  assert.equal(move(g, 24), false);
  const h = play();
  for (const pos of [21, 16, 15]) assert.ok(move(h, pos));
  assert.ok(h.state.shield);
  seal(h);
  h.dispatch('roll', {});
  h.dispatch('next', {});
  assert.ok(move(h, 10));
  assert.equal(h.state.penalty, 2);
  assert.ok(move(h, 5));
  assert.ok(move(h, 0));
  assert.ok(h.state.scout);
  seal(h);
  h.dispatch('roll', {});
  h.dispatch('next', {});
  assert.ok(h.state.intel);
  assert.equal(h.state.penalty, 0);
});

test('a local fallback cannot count a failure or spend the reserved sticker', () => {
  const g = play();
  g.dispatch('sticker', { skill: 'wit' });
  const before = g.state;
  const f = trpg.steps.declare.fallback();
  assert.ok(g.dispatch(f.name, f.args, { source: 'system' }).ok);
  assert.deepEqual(g.state, { ...before, backup: 'zh-Hant' });
  assert.equal(g.dispatch('roll', {}).ok, false);
  assert.ok(seal(g).ok);
  assert.equal(g.state.backup, null);
});

test('five locales use the same scene in the estimate, prompt and on-screen fallback', async () => {
  const { messages, localize } = await import('../cards/trpg/language.mjs');
  const { definition } = await import('../cards/trpg/game.mjs');
  const { surface } = await import('../cards/trpg/surface.mjs');
  for (const [tag, language] of Object.entries({
    'zh-TW': 'zh-Hant',
    'zh-CN': 'zh-Hans',
    'ja-JP': 'ja',
    ko: 'ko',
    'en-US': 'en',
  })) {
    const { locale, t } = localize(tag);
    assert.equal(locale, language);
    const { input, duplicates } = await surface(language);
    assert.equal(input.language, language);
    assert.equal(input.scene, messages[language].card.scenes[0]);
    assert.deepEqual(duplicates, []);
    assert.ok(t('declareAction').trim().length > 0);
    assert.doesNotMatch(t('declareAction'), /積分|积分|credit|ポイント|포인트|免費|免费|free|無料|무료/i);
    const def = definition(locale),
      g = createGame(def, {});
    const f = def.steps.declare.fallback();
    assert.equal(g.dispatch(f.name, f.args).ok, false);
    assert.ok(g.dispatch(f.name, f.args, { source: 'system' }).ok);
    assert.equal(g.state.backup, language);
    assert.deepEqual(g.replay(g.log()), g.state);
  }
});

test('free early ending reports only resolved acts, including an empty first act', () => {
  const g = play();
  assert.ok(g.dispatch('retire', {}).ok);
  assert.deepEqual(g.state.report, []);
  assert.equal(g.state.phase, 'report');
  assert.equal(g.dispatch('next', {}).ok, false);
  assert.equal(seal(g).ok, false);
  assert.throws(() => trpg.steps.declare.vars(g.state, 'A'));
  const h = play();
  const rows = [];
  for (let act = 1; act <= 2; act++) {
    assert.ok(seal(h).ok);
    assert.ok(h.dispatch('roll', {}).ok);
    const { face, outcome } = h.state.last;
    rows.push({ act, face, outcome });
    assert.ok(h.dispatch('next', {}).ok);
  }
  assert.ok(h.dispatch('retire', {}).ok);
  assert.deepEqual(h.state.report, rows);
  assert.equal(h.state.over, 'retired');
  assert.equal(h.dispatch('retire', {}).ok, false);
  assert.deepEqual(h.replay(h.log()), h.state);
  h.save.startNew();
  assert.deepEqual(h.state.report, []);
});

test('an insufficient estimate stays distinguishable before any paid turn', async () => {
  const { offer } = await import('../cards/trpg/quote.mjs');
  const turn = { plan: async () => ({ steps: [{ ok: false, code: 'INSUFFICIENT' }] }) };
  await assert.rejects(offer({ turn }, 'A'), { code: 'INSUFFICIENT' });
});

test('closing at a paid hand or after a roll never adds a roll to the report', () => {
  for (const rolled of [false, true]) {
    const g = play();
    assert.ok(seal(g).ok);
    if (rolled) assert.ok(g.dispatch('roll', {}).ok);
    assert.ok(g.dispatch('retire', {}).ok);
    assert.equal(g.state.report.length, Number(rolled));
    assert.equal(g.dispatch('roll', {}).ok, false);
  }
});

test('rate limits preserve the supplied delay and a refused estimate never opens a batch', async () => {
  const { offer } = await import('../cards/trpg/quote.mjs');
  for (const [code, retryAfter] of [['RATE_LIMITED', 9], ['PAUSED', undefined]]) {
    const turn = { plan: async () => ({ steps: [{ ok: false, code, retryAfter }] }) };
    await assert.rejects(offer({ turn }, 'A'), (e) => e.code === code && e.retryAfter === retryAfter);
  }
});

test('rate limit messages handle missing seconds and nested SDK delays in all languages', async () => {
  const { localize, messages } = await import('../cards/trpg/language.mjs');
  for (const tag of Object.keys(messages)) {
    const { ui, t, waitMessage } = localize(tag);
    const prefix = ui.unavailable + (['zh-Hans', 'zh-Hant', 'ja'].includes(tag) ? '' : ' ');
    assert.equal(waitMessage({ code: 'PAUSED' }), prefix + ui.tryLater);
    const text = prefix + t('waitSeconds', { seconds: 7 });
    assert.equal(waitMessage({ code: 'PAUSED', data: { retryAfter: 6.7 } }), text);
    assert.equal(waitMessage({ error: 'RATE_LIMITED', retryAfter: 7 }), text);
    assert.equal(waitMessage({ error: 'INSUFFICIENT' }), '');
  }
});

test('opening a fork waits for the shared history check and never starts over an active restore', async () => {
  const { openBoard } = await import('../cards/trpg/quote.mjs');
  for (const mode of ['fresh', 'saved', 'rewound', 'navigated', 'locked']) {
    const events = [];
    const game = {
      save: {
        restore: async () => { events.push('restore'); return mode === 'saved'; },
        startNew: () => { events.push('start'); return true; },
      },
      locked: mode === 'locked' ? 'progress_unverified' : null,
    };
    const barrier = {
      async whenPlayable() {
        await Promise.resolve();
        events.push('checked');
        this.restoreOffered = mode === 'rewound';
      },
    };
    await openBoard(game, barrier, () => mode !== 'navigated');
    assert.deepEqual(events, mode === 'fresh' ? ['restore', 'checked', 'start'] : ['restore', 'checked'], mode);
  }
});

test('missing estimate in trpg offer still proceeds directly without opening a batch', async () => {
  const { offer } = await import('../cards/trpg/quote.mjs');
  const runs = [];
  const plan = { steps: [{ ok: false, code: 'NETWORK' }], maxCharge: 0, expectedCharge: null };
  const game = {
    turn: {
      plan: async () => plan,
      run: async (arg, opts) => {
        runs.push([arg, opts]);
        return { rows: [{ status: 'applied', charged: 5, settled: true }], charged: 5 };
      },
    },
  };
  const ticket = await offer(game, '向前試探');
  assert.equal(ticket.max, null);
  assert.equal(ticket.valid('向前試探'), true);
  const res = await ticket.run('向前試探');
  assert.equal(res.charged, 5);
  assert.deepEqual(runs, [[plan, undefined]]);
});
