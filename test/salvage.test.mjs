import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../components/game-core/dist/index.mjs';
import { cases, salvage, daily, randomCase, pool, cast, choices, inquiry, LINE_MAX } from '../cards/salvage/game.mjs';

const fresh = (id = 0) => createGame(salvage, {}, { seed: 'daily:' + id });
const reply = (g, hitLevel, item = 0) =>
  g.dispatch('retort', { hitLevel, item, line: '我沒去過！' }, { source: 'model' });
function land(g, kind) {
  const s = g.state;
  for (let ms = s.ready; ms < 20000; ms += 24) {
    const shot = cast(s, ms);
    if (shot.kind === kind && shot.end <= 20000) {
      assert.ok(g.dispatch('cast', { ms }).ok);
      return shot;
    }
  }
  assert.fail('unreachable ' + kind);
}
function ask(g, level) {
  if (g.state.phase === 'pool') assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
  assert.ok(reply(g, level).ok);
  if (g.state.phase === 'reply') assert.ok(g.dispatch('next', {}).ok);
}
test('UTC+8 daily rollover and no immediate random repeat', () => {
  const t = Date.parse('2026-12-14T16:00:00Z');
  assert.notEqual(daily(t - 1), daily(t));
  for (let i = 0; i < cases.length; i++)
    for (const f of [0, 0.5, 0.99999]) {
      const n = randomCase(i, f);
      assert.ok(cases[n] && n !== i);
    }
});
test('the hook resolves the first swept collision and cannot refire while hauling', () => {
  const g = fresh();
  const t = land(g, 'cup');
  assert.ok(t.end - t.ms > 3000);
  assert.equal(g.dispatch('cast', { ms: t.ms + 100 }).ok, false);
  assert.equal(g.state.bag.length, 0);
  assert.equal(g.dispatch('finish', { ms: 12000 }).ok, false);
  land(g, 'surface');
  const clue = land(g, 'surface');
  assert.equal(g.state.phase, 'ask');
  assert.deepEqual(g.state.bag.at(-1), clue.name);
  assert.equal(g.dispatch('cast', { ms: 19999 }).ok, false);
});
test('empty round can ask with washed-up evidence, never guesses through locks', () => {
  const g = fresh();
  assert.equal(reply(g, 'direct').ok, false);
  for (let i = 0; i < 3; i++) {
    assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
    assert.equal(g.state.bag.length, 1);
    ask(g, 'miss');
    if (i < 2) assert.equal(pool(g.state, 0).filter((o) => o.kind === 'cup').length, 3);
  }
  const [a, b] = choices(g.state);
  assert.ok(!a.includes(cases[0].place) && !b.includes(cases[0].act));
  assert.equal(g.dispatch('solve', { place: cases[0].place, act: cases[0].act }).ok, false);
  assert.ok(g.dispatch('solve', { place: a[0], act: b[0] }).ok);
  assert.equal(g.state.won, false);
});
test('players cannot forge model calls, send unearned items or overlong questions', () => {
  const g = fresh();
  ask(g, 'graze');
  assert.equal(pool(g.state, 0).filter((o) => o.kind === 'cup').length, 0);
  assert.notEqual(
    pool(g.state, 0).find((o) => o.kind === 'clue').x,
    pool(g.state, 500).find((o) => o.kind === 'clue').x,
  );
  land(g, 'clue');
  assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
  assert.equal(g.dispatch('retort', { hitLevel: 'direct', item: 0, line: 'x' }).ok, false);
  assert.equal(reply(g, 'direct', 99).ok, false);
  assert.throws(() => inquiry(g.state, { evidence: 'fake', question: 'x' }));
  assert.throws(() => inquiry(g.state, { evidence: g.state.bag[0], question: '字'.repeat(51) }));
  assert.ok(choices(g.state)[0].includes(cases[0].place));
  assert.ok(!choices(g.state)[1].includes(cases[0].act));
  ask(g, 'graze');
  land(g, 'clue');
  assert.ok(choices(g.state)[1].includes(cases[0].act));
});
test('every case can be won, final judgement alone cannot unlock, log replays', () => {
  for (let i = 0; i < cases.length; i++) {
    const g = fresh(i),
      c = cases[i];
    land(g, 'surface');
    ask(g, 'direct');
    assert.ok(!choices(g.state)[0].includes(c.place));
    assert.ok(pool(g.state, 0).some((o) => o.kind === 'shield'));
    land(g, 'gold');
    ask(g, 'miss');
    ask(g, 'direct');
    assert.ok(g.dispatch('solve', { place: c.place, act: c.act }).ok);
    assert.equal(g.state.won, true);
    assert.equal(g.state.rounds.length, 3);
    assert.deepEqual(g.replay(g.log()), g.state);
  }
});

test('stale or duplicate confirmation cannot spend, missing quote runs directly without maxCharge', async () => {
  const { cashier } = await import('../cards/salvage/payment.mjs');
  const pending = [],
    runs = [];
  const c = cashier({
    plan: ([x]) => new Promise((resolve) => pending.push(resolve)),
    run: (q, b) => runs.push([q, b]),
  });
  const quote = { steps: [{ ok: true }], expectedCharge: 17, maxCharge: 42 };
  const a = c.price({ question: 'old' }),
    b = c.price({ question: 'new' });
  assert.equal(pending.length, 1);
  pending[0](quote);
  assert.equal(await a, null);
  await Promise.resolve();
  pending[1](quote);
  const oldDisplay = await b;
  assert.deepEqual(oldDisplay, quote);
  c.invalidate();
  assert.throws(() => c.buy(oldDisplay));
  const unquotedReq = c.price({});
  await Promise.resolve();
  await Promise.resolve();
  const missingQuote = { steps: [{ ok: false }] };
  pending[2](missingQuote);
  const unquoted = await unquotedReq;
  assert.equal(unquoted.unquoted, true);
  assert.equal(unquoted.maxCharge, null);
  c.buy(unquoted);
  const fresh = c.price({});
  await Promise.resolve();
  await Promise.resolve();
  pending[3](quote);
  const current = await fresh;
  assert.throws(() => c.buy(oldDisplay));
  c.buy(current);
  assert.throws(() => c.buy(current));
  assert.deepEqual(runs, [[missingQuote, undefined], [quote, { maxCharge: 42 }]]);
});

function trial() {
  const store = new Map(),
    calls = [];
  const q = { expectedCharge: 17, maxCharge: 42, expiresAt: '2099-01-01T00:00:00Z' };
  const sdk = {
    save: {
      get: (k) => structuredClone(store.get(k)),
      keys: () => [...store.keys()],
      set: async (k, v) => store.set(k, structuredClone(v)),
      remove: async (k) => store.delete(k),
    },
    capabilities: () => ({ contexts: true }),
    history: {
      capabilities: () => ({ available: true }),
      list: async () => ({ complete: true, items: [], conversationKey: 'trial', revision: '1' }),
    },
    context: {
      instances: async () => [],
      list: async () => ({ entries: [] }),
      quoteMany: async () => [{ ok: true, quote: q }],
      quote: async () => q,
      run: async (id, vars, opts) => {
        calls.push({ id, vars, opts });
        return {
          status: 'complete',
          charged: 14,
          settled: true,
          toolCall: {
            valid: true,
            name: 'retort',
            args: { hitLevel: 'direct', item: 1, line: '不是我的當票！' },
          },
        };
      },
    },
    batch: { open: async () => ({ batchId: 'one' }), close: async () => ({ settled: true, charged: 14 }) },
  };
  return { sdk, calls, game: () => createGame(salvage, sdk, { seed: 'daily:2' }) };
}

test('random replay checkpoints the new case over the previous report', async () => {
  const { game } = trial(),
    g = game();
  for (let i = 0; i < 3; i++) ask(g, 'miss');
  const [p, a] = choices(g.state);
  g.dispatch('solve', { place: p[0], act: a[0] });
  assert.ok((await g.save.checkpoint()).ok);
  const { begin } = await import('../cards/salvage/game.mjs');
  assert.ok(await begin(g, 'random:3'));
  const reloaded = game();
  assert.ok(await reloaded.save.restore());
  assert.deepEqual(reloaded.state, g.state);
  assert.equal(reloaded.state.mode, 'random');
});

test('one paid core step uses only the card tool and survives reload without another call', async () => {
  const { calls, game } = trial(),
    g = game();
  g.dispatch('finish', { ms: 20000 });
  const input = { question: '你是不是把盔甲押了？', evidence: g.state.bag[0] };
  const quote = await g.turn.plan([{ step: 'question', input }]);
  assert.equal(quote.expectedCharge, 17);
  assert.equal(calls.length, 0);
  const result = await g.turn.run(quote, { maxCharge: quote.maxCharge });
  assert.equal(result.charged, 14);
  assert.equal(g.state.phase, 'reply');
  assert.equal(g.state.rounds[0].name, cases[2].gold[1]);
  assert.equal(calls[0].id, 'hero');
  assert.equal(calls[0].opts.tool, 'retort');
  assert.equal(calls[0].vars.question, input.question);
  assert.equal(calls[0].vars.hg.commands, undefined);
  assert.equal(JSON.stringify(calls[0].vars).includes(cases[2].truth), false);
  const next = game();
  assert.ok(await next.save.restore());
  assert.equal(await next.turn.resume(), null);
  assert.deepEqual(next.state, g.state);
  assert.equal(calls.length, 1);
});

test('packaged declarations agree with the command, question and tag contracts', async () => {
  const { readFileSync } = await import('node:fs');
  const { default: Ajv } = await import('ajv');
  const json = (name) => JSON.parse(readFileSync(new URL('../' + name, import.meta.url)));
  const card = json('cards/salvage/card.json'),
    hero = json('cards/salvage/contexts/hero.json');
  assert.deepEqual(
    card.tools.map((x) => x.name),
    hero.tools,
  );
  assert.deepEqual(card.tools[0].schema, salvage.commands.retort.schema);
  assert.equal(hero.id, salvage.steps.question.context);
  assert.equal(hero.history, 'none');
  const prompt = json('cards/salvage/' + hero.preset).st.prompts[0].content;
  const valid = new Ajv().compile(hero.input.schema);
  for (const [i, c] of cases.entries()) {
    assert.ok(prompt.includes(i + '｜' + c.boast + '｜' + c.place + c.act + '｜' + c.truth));
    const g = fresh(i);
    g.dispatch('finish', { ms: 20000 });
    const v = inquiry(g.state, { question: '你真的去了？', evidence: g.state.bag[0] });
    assert.ok(valid({ ...v, hg: {} }));
  }
  const catalog = json('contracts/game-tags.json').tags;
  assert.ok(card.tags.includes('遊戲'));
  for (const id of card.game.tags) assert.ok(catalog.some((t) => t.id === id && !t.adult));
  for (const file of card.game.promoImages) {
    const data = readFileSync(new URL('../cards/salvage/' + file, import.meta.url));
    assert.ok(data.length > 0 && data.length <= 2 * 1024 ** 2);
  }
});

test('a refused budget cannot turn into a first model call after a top-up and reload', async () => {
  const { game, sdk, calls } = trial(),
    g = game();
  const { recoverQuestion, cashier } = await import('../cards/salvage/payment.mjs');
  g.dispatch('finish', { ms: 20000 });
  const input = { question: '你把盔甲押了嗎？', evidence: g.state.bag[0] };
  const cash = cashier(g.turn, () => g.save.checkpoint());
  const quote = await cash.price(input);
  const open = sdk.batch.open;
  sdk.batch.open = async () => {
    throw Object.assign(new Error('insufficient'), { code: 'INSUFFICIENT' });
  };
  await assert.rejects(cash.buy(quote), { code: 'INSUFFICIENT' });
  assert.equal(g.turn.pending(), null);
  sdk.batch.open = open;
  const next = game();
  await next.save.restore();
  await recoverQuestion(next);
  assert.equal(calls.length, 0);
  assert.equal(next.state.phase, 'ask');
  assert.equal(next.turn.pending(), null);
  const confirmed = await next.turn.plan([{ step: 'question', input }]);
  await next.turn.run(confirmed, { maxCharge: confirmed.maxCharge });
  assert.equal(calls.length, 1);
});

test('three trophies retain independent slot identity', () => {
  const g = fresh();
  ask(g, 'miss');
  const items = pool(g.state, 0);
  const hit = land(g, 'cup');
  assert.equal(items.filter((o) => o.kind === 'cup' && o.slot !== hit.slot).length, 2);
});

async function interruptedQuestion() {
  const { game, sdk } = trial(),
    g = game();
  g.dispatch('finish', { ms: 20000 });
  const input = { question: '你輸了？', evidence: g.state.bag[0] };
  const keys = [],
    deliver = sdk.context.run,
    entries = [];
  let submitted;
  sdk.context.instances = async () => [{ context: 'hero', source: 'card', instance: '' }];
  sdk.context.list = async () => ({ entries: structuredClone(entries) });
  sdk.context.run = async (...args) => {
    submitted ??= args[1];
    keys.push(args[2].idempotencyKey);
    if (keys.length < 3) throw Error('network');
    return deliver(...args);
  };
  const quote = await g.turn.plan([{ step: 'question', input }]);
  assert.equal((await g.turn.run(quote, { maxCharge: quote.maxCharge })).rows[0].status, 'unknown');
  const reopen = async () => {
    const next = game();
    await next.save.restore();
    return next;
  };
  return { reopen, input, keys, entries, sdk, accepted: { seq: 1, callId: 'accepted', role: 'user', vars: submitted } };
}

test('reopening a paid question reads only local progress until the player checks the result', async () => {
  const { recoverQuestion } = await import('../cards/salvage/payment.mjs');
  const { reopen, keys, entries, accepted, sdk } = await interruptedQuestion();
  entries.push(accepted);
  const requests = [];
  for (const name of Object.keys(sdk.context)) {
    const original = sdk.context[name];
    sdk.context[name] = (...args) => {
      requests.push(name);
      return original(...args);
    };
  }
  const before = sdk.save.get('hg-pending');
  const next = await reopen();
  assert.equal((await recoverQuestion(next)).rows.at(-1).status, 'unknown');
  assert.deepEqual(requests, []);
  assert.deepEqual(sdk.save.get('hg-pending'), before);
  assert.equal(next.state.rounds.length, 0);
  const result = await recoverQuestion(next, { manual: true });
  assert.equal(result.rows.at(-1).status, 'applied');
  assert.ok(requests.indexOf('list') >= 0 && requests.indexOf('list') < requests.indexOf('run'));
  assert.equal(requests.filter((name) => name === 'run').length, 1);
  assert.equal(new Set(keys).size, 1);
  assert.equal(next.state.rounds.length, 1);
});

test('a missing receipt ends the attempt without a new call and requires fresh confirmation', async () => {
  const { cashier, recoverQuestion } = await import('../cards/salvage/payment.mjs');
  const { reopen, input, keys, sdk } = await interruptedQuestion();
  // Nothing arrived, so the batch charged nothing.
  sdk.batch.close = async () => ({ settled: true, charged: 0 });
  const next = await reopen();
  assert.equal(next.turn.pending().state, 'in-flight');
  const result = await recoverQuestion(next, { manual: true });
  assert.equal(result.rows.at(-1).status, 'stopped');
  assert.equal(result.rows.at(-1).error, 'confirmation_required');
  assert.equal(result.charged, null);
  assert.equal(next.turn.pending(), null);
  const again = await reopen();
  await recoverQuestion(again);
  assert.equal(again.state.phase, 'ask');
  assert.equal(again.state.bag[0], input.evidence);
  const cash = cashier(again.turn);
  const quote = await cash.price(input);
  assert.equal(keys.length, 2);
  assert.equal((await cash.buy(quote)).rows.at(-1).status, 'applied');
  assert.equal(keys.length, 3);
  assert.notEqual(keys[0], keys[2]);
});

test('a charged question whose receipt is gone shows the charge before it can be asked again', async () => {
  const { recoverQuestion, recoveryAction } = await import('../cards/salvage/payment.mjs');
  const { reopen, input, keys } = await interruptedQuestion();
  const next = await reopen();
  const result = await recoverQuestion(next, { manual: true });
  const row = result.rows.at(-1);
  assert.deepEqual([row.status, row.error, row.charged, row.settled], ['failed', 'discarded', 14, true]);
  assert.equal(result.charged, 14);
  assert.equal(recoveryAction(row, next.locked), null);
  assert.equal(keys.length, 2);
  assert.equal(next.turn.pending(), null);
  assert.equal(next.state.phase, 'ask');
  assert.equal(next.state.bag[0], input.evidence);
});

for (const remaining of ['older', 'newer']) {
  test(`known conflicting receipts stay unresolved on this page even with only the ${remaining} one left`, async () => {
    const { recoverQuestion, recoveryAction } = await import('../cards/salvage/payment.mjs');
    const { reopen, keys, entries, accepted, sdk } = await interruptedQuestion();
    entries.push(accepted, { ...accepted, seq: 2, callId: 'other' });
    const next = await reopen();
    assert.equal((await recoverQuestion(next, { manual: true })).rows.at(-1).status, 'unknown');
    assert.equal(keys.length, 2);
    const before = sdk.save.keys().map((key) => [key, sdk.save.get(key)]);
    entries.splice(remaining === 'older' ? 1 : 0, 1);
    const row = (await recoverQuestion(next, { manual: true })).rows.at(-1);
    assert.equal(recoveryAction(row, next.locked), 'check');
    assert.equal(next.turn.pending().state, 'in-flight');
    assert.deepEqual(sdk.save.keys().map((key) => [key, sdk.save.get(key)]), before);
    assert.equal(keys.length, 2);
    const reopened = await reopen();
    assert.equal((await recoverQuestion(reopened)).rows.at(-1).status, 'unknown');
    assert.equal(keys.length, 2);
    assert.equal((await recoverQuestion(reopened, { manual: true })).rows.at(-1).status, 'applied');
    assert.equal(reopened.turn.pending(), null);
    assert.equal(reopened.state.rounds.length, 1);
    assert.equal(keys.length, 3);
    assert.equal(new Set(keys).size, 1);
  });
}

test('an invalid recovered answer uses the free fallback without starting a paid repair', async () => {
  const { recoverQuestion } = await import('../cards/salvage/payment.mjs');
  const { reopen, keys, entries, accepted, sdk } = await interruptedQuestion();
  entries.push(accepted);
  sdk.context.run = async (_, vars, options) => {
    keys.push(options.idempotencyKey);
    return { status: 'complete', settled: true, charged: 10, toolCall: { valid: false } };
  };
  const next = await reopen();
  const result = await recoverQuestion(next, { manual: true });
  assert.equal(result.rows.at(-1).status, 'fallback');
  assert.equal(result.charged, 10);
  assert.equal(keys.length, 3);
  assert.equal(new Set(keys).size, 1);
  assert.equal(next.state.phase, 'ask');
  assert.equal(next.state.rounds.length, 0);
  assert.equal(next.turn.pending(), null);
});

test('quotes retain the reason to change model or wait instead of retrying blindly', async () => {
  const { cashier, reason } = await import('../cards/salvage/payment.mjs');
  for (const code of ['MODEL_UNSUPPORTED', 'RATE_LIMITED', 'INSUFFICIENT']) {
    const cash = cashier({ plan: async () => ({ steps: [{ ok: false, code }] }) });
    await assert.rejects(cash.price({}), { code });
    assert.ok(reason(code));
  }
});

test('changing language preserves collected evidence, case solution and matching artwork', async () => {
  const { language, translate, translations, forLocale } = await import('../cards/salvage/cases.mjs');
  assert.equal(language('zh-CN'), 'zh-Hans');
  assert.equal(language('zh-TW'), 'zh-Hant');
  for (const lang of ['en', 'ja', 'ko', 'zh-Hans', 'zh-Hant']) {
    const g = fresh(1);
    const before = pool(g.state, 0);
    const localized = translate(lang, 1, before[0].name);
    assert.equal(localized, translations[lang].cases[1].surface[0]);
    assert.equal(
      forLocale(lang).context,
      lang === 'zh-Hant' ? 'hero' : 'hero_' + lang.toLowerCase().replace('-', '_'),
    );
    assert.equal(before[0].icon, 'leaf');
  }
});

test('all localized context requests use the corresponding server-side file, without the solution in vars', async () => {
  const { readFileSync } = await import('node:fs');
  const { gameFor } = await import('../cards/salvage/game.mjs');
  const { translations } = await import('../cards/salvage/cases.mjs');
  const read = (file) => JSON.parse(readFileSync(new URL('../cards/salvage/' + file, import.meta.url)));
  for (const [lang, dict] of Object.entries(translations)) {
    const step = gameFor(lang).steps.question;
    const file = read('contexts/' + step.context + '.json');
    assert.equal(file.id, step.context);
    const content = read(file.preset).st.prompts[0].content;
    for (const [id, record] of dict.cases.entries()) {
      const g = fresh(id);
      g.dispatch('finish', { ms: 20000 });
      const vars = step.vars(g.state, { question: '?', evidence: g.state.bag[0] });
      assert.equal(vars.evidence, record.surface[0]);
      assert.ok(content.includes(record.truth) && content.includes(record.gold.join('/')));
      assert.ok(!JSON.stringify(vars).includes(record.truth));
    }
  }
});

test('free closure keeps only earned evidence and actual testimony, even before the first paid answer', async () => {
  for (const n of [0, 1, 2]) {
    const { game, calls } = trial();
    const g = game();
    for (let i = 0; i < n; i++) ask(g, 'graze');
    land(g, n ? 'clue' : 'surface');
    assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
    const before = g.state;
    assert.ok(g.dispatch('closeCase', {}).ok);
    assert.equal(g.state.phase, 'report');
    assert.equal(g.state.early, true);
    assert.equal(g.state.pick, undefined);
    assert.equal(g.state.won, undefined);
    assert.deepEqual(g.state.bag, before.bag);
    assert.deepEqual(g.state.rounds, before.rounds);
    assert.equal(g.dispatch('closeCase', {}).ok, false);
    assert.equal(reply(g, 'direct').ok, false);
    assert.deepEqual(g.replay(g.log()), g.state);
    assert.ok((await g.save.checkpoint()).ok);
    const restored = game();
    assert.ok(await restored.save.restore());
    assert.deepEqual(restored.state, g.state);
    assert.equal(calls.length, 0);
  }
});

test('one confirmed limit covers at most one format repair and reports the sum, even on fallback', async () => {
  const { cashier } = await import('../cards/salvage/payment.mjs');
  const { default: Ajv } = await import('ajv');
  const { readFileSync } = await import('node:fs');
  const schema = JSON.parse(readFileSync(new URL('../cards/salvage/contexts/hero.json', import.meta.url)))
    .input.schema;
  const validate = new Ajv().compile(schema);
  for (const outcome of ['repaired', 'malformed', 'too expensive']) {
    const { game, sdk } = trial(),
      g = game(),
      cash = cashier(g.turn);
    g.dispatch('finish', { ms: 20000 });
    const before = g.state,
      keys = [],
      opened = [];
    const original = sdk.context.run;
    sdk.batch.open = async ({ maxCharge }) => {
      opened.push(maxCharge);
      return { batchId: 'one' };
    };
    sdk.context.quote = async (_, vars) => ({
      maxCharge: vars.hgRepair && outcome === 'too expensive' ? 80 : 42,
    });
    sdk.context.run = async (id, vars, opts) => {
      assert.equal(validate(vars), true, JSON.stringify(validate.errors));
      keys.push(opts.idempotencyKey);
      if (keys.length === 2 && outcome === 'repaired') return original(id, vars, opts);
      return { status: 'complete', settled: true, charged: 10, toolCall: { valid: false } };
    };
    const quote = await cash.price({ question: '真的嗎？', evidence: before.bag[0] });
    assert.equal(quote.expectedCharge, 17);
    assert.equal(quote.maxCharge, 84);
    const result = await cash.buy(quote);
    assert.deepEqual(opened, [84]);
    assert.equal(keys.length, outcome === 'too expensive' ? 1 : 2);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(result.charged, outcome === 'repaired' ? 24 : outcome === 'malformed' ? 20 : 10);
    if (outcome === 'repaired') {
      assert.equal(g.state.rounds.length, 1);
      assert.equal(g.state.phase, 'reply');
    } else {
      assert.equal(result.rows.at(-1).status, 'fallback');
      if (outcome === 'too expensive') assert.equal(result.rows.at(-1).error, 'budget_exceeded');
      assert.equal(g.state.phase, 'ask');
      assert.deepEqual(g.state.rounds, []);
      assert.deepEqual(g.state.bag, before.bag);
      assert.ok(g.dispatch('closeCase', {}).ok);
    }
  }
});

test('the free exit is available before fishing and between questions, without a quote', () => {
  for (const phase of ['pool', 'reply']) {
    const { game, calls } = trial();
    const g = game();
    if (phase === 'reply') {
      g.dispatch('finish', { ms: 20000 });
      assert.ok(reply(g, 'direct').ok);
    }
    assert.equal(g.state.phase, phase);
    assert.ok(g.dispatch('closeCase', {}).ok);
    assert.equal(g.state.phase, 'report');
    assert.equal(g.state.rounds.length, phase === 'reply' ? 1 : 0);
    assert.equal(calls.length, 0);
  }
});

test('a different conversation can ask while an interrupted question waits for its own receipt', async () => {
  const { game, sdk } = trial();
  const { cashier, recoverQuestion } = await import('../cards/salvage/payment.mjs');
  const original = sdk.context.run,
    keys = new Map(),
    seen = [];
  let route = 'A',
    ready = false;
  sdk.history.list = async () => ({ conversationKey: route, revision: '1', complete: true, items: [] });
  sdk.archive = { list: async () => ({ items: [{ id: route, isCurrent: true }] }) };
  sdk.context.instances = async () => [{ context: 'hero', source: 'card', instance: '' }];
  sdk.context.list = async () => ({ entries: keys.has(route) ? [keys.get(route)] : [] });
  sdk.context.run = async (id, vars, opts) => {
    seen.push([route, opts.idempotencyKey]);
    if (!keys.has(route)) keys.set(route, { role: 'user', seq: 1, callId: 'call-' + route, vars });
    if (route === 'A' && !ready) throw Error('lost response');
    return original(id, vars, opts);
  };
  async function play(g) {
    await g.save.restore();
    assert.equal(g.turn.pending(), null);
    g.dispatch('finish', { ms: 20000 });
    const cash = cashier(g.turn, () => g.save.checkpoint());
    return cash.buy(await cash.price({ question: route, evidence: g.state.bag[0] }));
  }
  assert.equal((await play(game())).rows.at(-1).status, 'unknown');
  route = 'B';
  assert.equal((await play(game())).rows.at(-1).status, 'applied');
  route = 'A';
  ready = true;
  const resumed = game();
  await resumed.save.restore();
  assert.equal(resumed.turn.pending().state, 'in-flight');
  assert.equal((await recoverQuestion(resumed)).rows.at(-1).status, 'unknown');
  assert.equal(seen.at(-1)[0], 'B');
  assert.equal((await recoverQuestion(resumed, { manual: true })).rows.at(-1).status, 'applied');
  assert.deepEqual(seen.at(-1), seen[0]);
  assert.equal(new Set(seen.map(([, key]) => key)).size, 2);
  assert.equal(resumed.state.rounds.length, 1);
});

test('retort keeps only dialogue and rejects empty markup without using a round', () => {
  const g = fresh();
  assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
  const answer = (line) =>
    g.dispatch('retort', { hitLevel: 'direct', item: 0, line }, { source: 'model' });
  assert.equal(answer('<b> </b><br/>').ok, false);
  assert.equal(g.state.phase, 'ask');
  assert.equal(g.state.rounds.length, 0);
  assert.ok(answer('<b title="a > b">沒證據！</b> 2 < 3，5 > 4').ok);
  assert.equal(g.state.rounds[0].line, '沒證據！ 2 < 3，5 > 4');
});

test('a retort longer than a line is kept and cut with an ellipsis, not refused', () => {
  const g = fresh();
  assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
  assert.ok(g.dispatch('retort', { hitLevel: 'graze', item: 0, line: '說'.repeat(LINE_MAX + 20) }, { source: 'model' }).ok);
  const line = g.state.rounds[0].line;
  assert.equal(Array.from(line).length, LINE_MAX);
  assert.ok(line.endsWith('…'));
});

test('a refused quote keeps the wait time and a refused hold saves only evidence', async () => {
  const { cashier, reason } = await import('../cards/salvage/payment.mjs');
  for (const code of ['PAUSED', 'RATE_LIMITED']) {
    const denied = { code, retryAfter: 17 };
    const first = cashier({ plan: async () => ({ steps: [{ ok: false, ...denied }] }) });
    await assert.rejects(first.price({}), denied);
    for (const lang of ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko']) {
      assert.match(reason(code, lang, 17), /17/);
      assert.doesNotMatch(reason(code, lang), /\d|undefined|\{seconds\}/);
    }
    let saves = 0;
    const cash = cashier(
      {
        plan: async () => ({ steps: [{ ok: true }], maxCharge: 42 }),
        pending: () => false,
        run: async () => {
          throw Object.assign(Error(code), denied);
        },
      },
      async () => {
        saves++;
      },
    );
    const quote = await cash.price({});
    await assert.rejects(cash.buy(quote), denied);
    assert.equal(saves, 1);
    assert.throws(() => cash.buy(quote));
  }
});

test('a throttled receipt requires manual confirmation and matching evidence to retry the same key', async () => {
  const { reason, recoverQuestion } = await import('../cards/salvage/payment.mjs');
  const { translations } = await import('../cards/salvage/cases.mjs');
  const { reopen, entries, accepted, sdk, keys } = await interruptedQuestion();
  entries.push(accepted);
  const deliver = sdk.context.run;
  sdk.context.run = async (id, vars, options) => {
    if (keys.length === 3) return deliver(id, vars, options);
    keys.push(options.idempotencyKey);
    throw Object.assign(new Error('Paused'), { code: 'PAUSED', data: { retryAfter: 5 } });
  };
  for (let i = 0; i < 2; i++) {
    const next = await reopen();
    // The first check is manual. Reopening after refusal must not repeat it.
    const row = (await recoverQuestion(next, { manual: i === 0 })).rows.at(-1);
    assert.equal(row.status, 'unknown');
    assert.equal(row.charged, null);
    assert.equal(row.retryAfter, 5);
    assert.equal(keys.length, 3);
    assert.equal(new Set(keys).size, 1);
    for (const [lang, { ui }] of Object.entries(translations)) {
      const hint = reason(row.error, lang, row.retryAfter, row.status);
      assert.notEqual(hint, reason(row.error, lang, row.retryAfter));
      assert.equal(hint, ui.reconcileWaitSeconds.replace('{seconds}', '5'));
      assert.equal(reason('RATE_LIMITED', lang, undefined, row.status), ui.reconcileWaitNone);
    }
  }

  const manual = await reopen();
  entries.pop();
  assert.equal((await recoverQuestion(manual, { manual: true })).rows.at(-1).status, 'unknown');
  assert.equal(keys.length, 3);
  entries.push(accepted);
  const result = await recoverQuestion(manual, { manual: true });
  assert.equal(result.rows.at(-1).status, 'applied');
  assert.equal(keys.length, 4);
  assert.equal(new Set(keys).size, 1);
  assert.equal(manual.state.rounds.length, 1);
  assert.equal(manual.turn.pending(), null);
  assert.equal(await recoverQuestion(await reopen()), null);
  assert.equal(keys.length, 4);
});

test('an unavailable paid record blocks the next hold without offering a useless receipt check', async () => {
  const { cashier, recoveryAction } = await import('../cards/salvage/payment.mjs');
  const { sdk, game, calls } = trial();
  const entries = [];
  const run = sdk.context.run;
  let holds = 0;
  sdk.context.instances = async () => [{ context: 'hero', source: 'card', instance: '' }];
  sdk.context.list = async () => ({ entries: structuredClone(entries) });
  sdk.context.run = async (id, vars, opts) => {
    entries.push({ role: 'user', seq: 1, callId: 'first', vars });
    return { ...(await run(id, vars, opts)), callId: 'first' };
  };
  sdk.batch.open = async () => {
    holds++;
    return { batchId: 'trial' };
  };
  async function play(g) {
    assert.ok(g.dispatch('finish', { ms: 20000 }).ok);
    const cash = cashier(g.turn, () => g.save.checkpoint());
    const quote = await cash.price({ question: '你還記得嗎？', evidence: g.state.bag[0] });
    return (await cash.buy(quote)).rows.at(-1);
  }
  assert.equal((await play(game())).status, 'applied');
  entries.length = 0;
  const next = game();
  assert.ok(await next.save.restore());
  assert.ok(next.dispatch('next', {}).ok);
  const row = await play(next);
  assert.equal(holds, 1);
  assert.equal(calls.length, 1);
  assert.equal(next.turn.pending(), null);
  assert.equal(next.dispatch('closeCase', {}).ok, false);
  assert.equal(next.locked, 'progress_unverified');
  assert.equal(recoveryAction(row, next.locked), 'unverified');
  assert.equal(await next.save.restore(), false);
  assert.equal(recoveryAction(undefined, next.locked), 'unverified');
});

test('a later admitted question requires reload instead of another receipt check on the old page', async () => {
  const { recoverQuestion, recoveryAction } = await import('../cards/salvage/payment.mjs');
  const { reopen, entries, accepted, sdk, keys } = await interruptedQuestion();
  const stale = await reopen();
  const later = structuredClone(accepted);
  later.seq++;
  later.callId = 'later';
  later.vars.hg.operation += ':next';
  entries.push(accepted, later);
  const before = sdk.save.get('hg-pending');
  assert.ok(before);
  const result = await recoverQuestion(stale, { manual: true });
  const row = result.rows.at(-1);
  assert.equal(row.error, 'newer_progress');
  assert.equal(keys.length, 2);
  assert.deepEqual(sdk.save.get('hg-pending'), before);
  assert.equal(recoveryAction(row), 'reload');
  // Navigation clears the card's transient row. No save:missing event is emitted
  // when restore is denied, so the screen has only the core's lock to go on.
  assert.equal(await stale.save.restore(), false);
  assert.equal(recoveryAction(undefined, stale.locked), 'reload');
  assert.equal(recoveryAction({ status: 'unknown' }, stale.locked), 'reload');
  assert.equal(recoveryAction(undefined, null), null);
  assert.equal(recoveryAction({ status: 'unknown', error: 'RATE_LIMITED' }), 'check');
  assert.equal(recoveryAction({ status: 'applied' }), null);
});
