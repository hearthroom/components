import { dictionary } from '../cards/werewolf/i18n.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../components/game-core/dist/index.mjs';
import { guild, actors, cup, tickMs, route, sight, evidence, patrol, LINE_MAX } from '../cards/werewolf/game.mjs';
const game = () => createGame(guild, {}, { seed: 'night' });
function doIt(g, name, args = {}, source = 'player') {
  const result = g.dispatch(name, args, { source });
  assert.ok(result.ok, result.error);
}
function ticks(g, n) {
  for (let i = 0; i < n; i++) doIt(g, 'tick', {}, 'system');
}
function enter(g) {
  doIt(g, 'enter');
  doIt(g, 'walk', { to: cup });
  while (g.state.phase === 'hunt') ticks(g, 1);
  assert.equal(g.state.phase, 'dark');
}
test('free prologue expires without starting the blackout', () => {
  const g = game();
  doIt(g, 'enter');
  ticks(g, 60000 / tickMs);
  assert.equal(g.state.end, 'locked');
  assert.equal(g.turnNo, 0);
  assert.equal(g.dispatch('plant', { who: 'knight' }).ok, false);
});
test('walls block light and walking, records and planting survive replay', () => {
  assert.equal(sight(3, 1, 5), false);
  assert.ok(route(3, 5).length > 2);
  const g = game();
  enter(g);
  doIt(g, 'plant', { who: 'knight' });
  assert.equal(g.dispatch('plant', { who: 'seer' }).ok, false);
  doIt(g, 'walk', { to: 119 });
  ticks(g, 30000 / tickMs - 1);
  assert.equal(g.state.phase, 'dark');
  ticks(g, 1);
  assert.equal(g.state.phase, 'table');
  assert.equal(g.state.drops[0].at, cup);
  assert.deepEqual(g.replay(g.log()), g.state);
  for (const id of actors)
    assert.match(evidence(g.state, id, 0), new RegExp(dictionary('zh-Hant').rooms[g.state.book[id][0].room]));
});
const reply = { line: '別拿我的手套作文章。', pick: 0 };
const votes = { you: -2, seer: 0, cook: 0, knight: 2, clerk: 0 };
const table = { ...Object.fromEntries(actors.map((id) => [id, reply])), votes };
test('a witness line longer than a line is kept and cut with an ellipsis, not refused', () => {
  const g = game();
  enter(g);
  doIt(g, 'plant', { who: 'knight' });
  ticks(g, 120);
  const long = { ...reply, line: '證'.repeat(LINE_MAX + 15) };
  doIt(g, 'testify', { ...Object.fromEntries(actors.map((id) => [id, long])), votes }, 'model');
  for (const l of g.state.minutes.at(-1).lines) {
    assert.equal(Array.from(l.line).length, LINE_MAX);
    assert.ok(l.line.endsWith('…'));
  }
});

test('only the game can expel a suspect, evidence and deltas cannot be forged', () => {
  const g = game();
  enter(g);
  doIt(g, 'plant', { who: 'knight' });
  ticks(g, 120);
  const model = (args) => g.dispatch('testify', args, { source: 'model' }).ok;
  assert.equal(model({ ...table, votes: { ...votes, you: -3 } }), false);
  assert.equal(model({ ...table, cook: { ...reply, pick: 999 } }), false);
  assert.equal(model({ ...table, winner: 'you' }), false);
  assert.equal(model(table), true);
  assert.equal(model(table), false);
  const solo = guild.steps.seer.vars(g.state, { lie: '投騎士' });
  assert.equal(solo.lie, '投騎士');
  assert.deepEqual(Object.keys(solo.witnesses), ['seer']);
  for (const id of ['seer', 'cook']) doIt(g, id + 'Reply', { ...reply, votes }, 'model');
  assert.equal(g.state.out[0], 'knight');
  assert.equal(g.state.phase, 'interval');
  doIt(g, 'next');
  ticks(g, 79);
  assert.equal(g.state.phase, 'dark');
  ticks(g, 1);
  assert.equal(model(table), false); // Cannot reuse a first-night observation.
  const recent = (id) => ({ ...reply, pick: g.state.book[id].length - 1 });
  assert.equal(
    model({
      ...table,
      ...Object.fromEntries(['seer', 'cook', 'clerk'].map((id) => [id, recent(id)])),
      votes: { ...votes, knight: 0, clerk: 2 },
    }),
    true,
  );
  assert.equal(g.dispatch('knightReply', { ...reply, votes }, { source: 'model' }).ok, false);
  for (const id of ['seer', 'cook'])
    doIt(g, id + 'Reply', { ...recent(id), votes: { ...votes, clerk: 2 } }, 'model');
  assert.equal(g.state.end, 'won');
  assert.equal(g.state.calls, 6);
  assert.deepEqual(g.replay(g.log()), g.state);
  assert.ok(Object.values(g.state.scores).every((n) => n >= 0 && n <= 10));
});

import { planHearing, hearingSession, recoveryAction } from '../cards/werewolf/hearing.mjs';
import { readFileSync } from 'node:fs';
function fixture() {
  const stored = new Map(),
    requests = [],
    runs = [];
  const quote = { expectedCharge: 17, maxCharge: 25 };
  const sdk = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: {
      capabilities: () => ({ available: true }),
      list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }),
    },
    save: {
      keys: () => [...stored.keys()],
      get: (k) => stored.get(k),
      set: async (k, v) => stored.set(k, v),
      remove: async (k) => stored.delete(k),
    },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [],
      list: async () => ({ entries: [] }),
      quoteMany: async (items) => {
        requests.push(...items);
        return [{ ok: true, quote }];
      },
      quote: async () => quote,
      run: async (id, vars, o) => {
        runs.push({ id, vars });
        return {
          status: 'complete',
          settled: true,
          charged: 17,
          toolCall: {
            valid: true,
            name: o.tool,
            args: id === 'table' ? table : { ...reply, votes: { ...votes, you: 9 } },
          },
        };
      },
    },
  };
  const session = hearingSession(createGame, guild, sdk, { seed: 'night' });
  return { sdk, g: session.game, execute: session.execute, requests, runs };
}

// Instrument the SDK boundary so a read-only history lookup also fails the
// page-open assertion, even if no model invocation follows it.
function trackContext(context) {
  const calls = [];
  for (const method of Object.keys(context)) {
    const original = context[method];
    context[method] = (...args) => {
      calls.push(method);
      return original.apply(context, args);
    };
  }
  return calls;
}
test('one repair keeps private testimony isolated and invalid replies never use a question', async () => {
  const { g, requests, runs, execute } = fixture();
  enter(g);
  ticks(g, 120);
  await assert.rejects(planHearing(g, 'seer', '偷跑'));
  const q = await planHearing(g, 'table', '');
  assert.equal(runs.length, 0);
  assert.equal(q.expectedCharge, 17);
  await execute(q);
  const q2 = await planHearing(g, 'cook', '我在找鹽。');
  assert.equal(runs.length, 1);
  const before = g.state;
  const r = await execute(q2);
  assert.deepEqual(r.rows.map((r) => r.status), ['failed', 'fallback']);
  assert.equal(r.charged, 34);
  assert.equal(runs.length, 3);
  assert.deepEqual(g.state, before);
  for (const [i, request] of requests.entries()) {
    const { hg, ...vars } = request.vars;
    const { hg: sent, ...actual } = runs[i].vars;
    assert.deepEqual(vars, actual);
    assert.deepEqual(hg.base, sent.base);
    assert.equal(hg.execution, sent.execution);
  }
  const { hgRepair, ...retried } = runs[2].vars;
  assert.equal(typeof hgRepair, 'string');
  assert.deepEqual(retried.witnesses, runs[1].vars.witnesses);
  for (const call of [...requests, ...runs]) {
    assert.ok(call.vars.hg.base);
    assert.equal('commands' in call.vars.hg, false);
  }
  assert.deepEqual(Object.keys(runs[1].vars.witnesses), ['cook']);
  assert.deepEqual(runs[1].vars.witnesses.cook.memory, [reply.line]);
  assert.equal(runs[1].vars.lie, '我在找鹽。');
});
test('each context is bound to its own schema and the shared tag catalog', () => {
  const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
  const card = json('../cards/werewolf/card.json');
  const catalog = json('../contracts/game-tags.json');
  assert.ok(card.tags.length && card.game.tags.every((id) => catalog.tags.some((t) => t.id === id)));
  for (const [id, step] of Object.entries(guild.steps)) {
    const ctx = json('../cards/werewolf/contexts/' + id + '.json');
    assert.equal(ctx.history, 'none');
    assert.deepEqual(ctx.tools, [step.tool]);
    assert.deepEqual(card.tools.find((t) => t.name === step.tool).schema, guild.commands[step.tool].schema);
    assert.ok(JSON.stringify(json('../cards/werewolf/' + ctx.preset)).includes(step.tool));
  }
});

test('stealing in three beams starts suspicion at seven and leaves three records', () => {
  const g = game();
  doIt(g, 'enter');
  for (let i = 0; i < 54; i++) {
    const probe = { ...g.state, clock: g.state.clock + 11 };
    if (actors.filter((id) => patrol(probe, id).cells.includes(cup)).length === 3) break;
    ticks(g, 1);
  }
  doIt(g, 'walk', { to: cup });
  while (g.state.phase === 'hunt') ticks(g, 1);
  assert.equal(g.state.lit.length, 3);
  assert.equal(g.state.scores.you, 7);
  for (const id of g.state.lit) assert.equal(g.state.book[id][0].sec, 0);
  doIt(g, 'plant', { who: 'knight' });
  assert.equal(g.state.scores.you, 9);
  assert.equal(g.state.scores.knight, 1);
});

test('a refused batch cannot spend on reopening after a top-up', async () => {
  const { g, sdk, runs, execute } = fixture();
  enter(g);
  ticks(g, 120);
  const q = await planHearing(g, 'table', '');
  const open = sdk.batch.open;
  sdk.batch.open = async () => {
    throw Object.assign(new Error('Insufficient'), { code: 'INSUFFICIENT' });
  };
  assert.equal((await execute(q)).refused, 'INSUFFICIENT');
  assert.equal(g.turn.pending(), null);
  sdk.batch.open = open;
  const { game: reopened, execute: resume } = hearingSession(createGame, guild, sdk);
  await reopened.save.restore();
  await resume();
  assert.equal(runs.length, 0);
  assert.equal(reopened.state.phase, 'table');
  assert.equal(reopened.turn.pending(), null);
});

test('every patrol moves one adjacent square and lights a contiguous path', () => {
  for (let clock = 0; clock < 180; clock += 3) {
    const positions = actors.map((id) => patrol({ clock, offset: 0 }, id));
    for (const p of positions) assert.ok([1, 11].includes(Math.abs(p.dir)));
    assert.equal(new Set(positions.map((p) => p.at)).size, 4);
  }
});
test('skipping the first drop never grants two in the second blackout', () => {
  const g = game();
  enter(g);
  ticks(g, 120);
  doIt(g, 'testify', table, 'model');
  for (const id of ['seer', 'cook']) doIt(g, id + 'Reply', { ...reply, votes }, 'model');
  doIt(g, 'next');
  doIt(g, 'plant', { who: 'clerk' });
  assert.equal(g.dispatch('plant', { who: 'clerk' }).ok, false);
});

test('an unacknowledged batch without an admitted context never auto-starts on reload', async () => {
  const { g, sdk, runs, execute } = fixture();
  enter(g);
  ticks(g, 120);
  let opens = 0;
  sdk.batch.open = async () => {
    opens++;
    throw new Error('lost acknowledgement');
  };
  await assert.rejects(execute(await planHearing(g, 'table', '')));
  assert.equal(g.turn.pending(), null);
  const session = hearingSession(createGame, guild, sdk);
  await session.game.save.restore();
  assert.equal(await session.execute(), null);
  assert.equal(opens, 1);
  assert.equal(runs.length, 0);
});
test('a null resume with unresolved storage never unlocks paid actions', async () => {
  const { g, sdk, execute } = fixture();
  enter(g);
  ticks(g, 120);
  const q = await planHearing(g, 'table', '');
  sdk.context.run = async () => {
    throw new Error('lost');
  };
  assert.equal((await execute(q)).rows.at(-1).status, 'unknown');
  sdk.context.instances = async () => {
    throw new Error('offline');
  };
  const calls = trackContext(sdk.context);
  assert.equal(recoveryAction((await execute()).rows), 'check');
  assert.deepEqual(calls, []);
  await assert.rejects(execute(undefined, { manual: true }), /unresolved/i);
  assert.ok(calls.includes('instances'));
  assert.ok(g.turn.pending());
});

test('expired quote stays unsent, keeps the meeting and requires fresh approval', async () => {
  const { g, sdk, runs, execute } = fixture();
  enter(g);
  ticks(g, 120);
  sdk.context.quoteMany = async () => [
    { ok: true, quote: { expectedCharge: 17, maxCharge: 25, expiresAt: '2000-01-01T00:00:00Z' } },
  ];
  const quote = await planHearing(g, 'table', '');
  assert.equal((await execute(quote)).refused, 'EXPIRED');
  assert.equal(runs.length, 0);
  assert.equal(g.state.phase, 'table');
  assert.equal(g.turnNo, 0);
  assert.equal(g.turn.pending(), null);
});

test('one ledger renders across five locales and sends the selected witness voice', () => {
  const g = game();
  enter(g);
  doIt(g, 'plant', { who: 'cook' });
  ticks(g, 120);
  const s = g.state;
  assert.doesNotMatch(JSON.stringify(s.book), /\p{Script=Han}/u);
  const lines = new Set();
  for (const locale of ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko']) {
    const vars = guild.steps.seer.vars(s, { lie: '?', locale });
    assert.equal(vars.locale, locale);
    assert.ok(vars.witnesses.seer.voice);
    const line = evidence(s, 'seer', 0, locale);
    assert.doesNotMatch(line, /undefined|\{\w+\}/);
    lines.add(line);
    if (locale === 'en') assert.doesNotMatch(JSON.stringify(vars), /\p{Script=Han}/u);
  }
  assert.equal(lines.size, 5);
});

test('leaving a hearing ends locally with the existing record, without a vote or another call', async () => {
  for (const heard of [false, true]) {
    const { g, sdk, requests, runs } = fixture();
    assert.equal(g.dispatch('leave', {}).ok, false);
    enter(g);
    doIt(g, 'plant', { who: 'knight' });
    ticks(g, 120);
    if (heard) doIt(g, 'testify', table, 'model');
    const before = g.state;
    doIt(g, 'leave');
    assert.deepEqual(g.state, { ...before, phase: 'end', end: 'left' });
    assert.equal(g.dispatch('next', {}).ok, false);
    assert.equal(g.dispatch('testify', table, { source: 'model' }).ok, false);
    await assert.rejects(planHearing(g, 'table', ''));
    await assert.rejects(planHearing(g, 'seer', '沒見過'));
    assert.deepEqual(g.replay(g.log()), g.state);
    assert.ok((await g.save.checkpoint()).ok);
    const reopened = hearingSession(createGame, guild, sdk);
    await reopened.game.save.restore();
    await reopened.execute();
    assert.deepEqual(reopened.game.state, g.state);
    assert.equal(requests.length, 0);
    assert.equal(runs.length, 0);
  }
});

test('one successful repair uses one statement and the player-approved ceiling for both calls', async () => {
  const { g, sdk, execute, runs } = fixture();
  enter(g);
  ticks(g, 120);
  let ceiling;
  sdk.batch.open = async ({ maxCharge }) => {
    ceiling = maxCharge;
    return { batchId: 'local' };
  };
  const original = sdk.context.run;
  sdk.context.run = async (...params) => {
    const response = await original(...params);
    if (runs.length === 1) response.toolCall.valid = false;
    return response;
  };
  const quote = await planHearing(g, 'table', '');
  const result = await execute(quote);
  assert.equal(ceiling, 50);
  assert.equal(runs.length, 2);
  assert.deepEqual(result.rows.map((r) => r.status), ['failed', 'applied']);
  assert.equal(result.charged, 34);
  assert.equal(g.state.calls, 1);
  assert.equal(g.state.minutes.length, 1);
});

test('a repair above the remaining limit is not submitted and never costs a statement', async () => {
  const { g, sdk, execute, runs } = fixture();
  enter(g);
  ticks(g, 120);
  const original = sdk.context.run;
  sdk.context.run = async (...params) => {
    const response = await original(...params);
    response.toolCall.valid = false;
    sdk.context.quote = async () => ({ maxCharge: 34 });
    return response;
  };
  const before = g.state;
  const result = await execute(await planHearing(g, 'table', ''));
  assert.equal(result.rows.at(-1).status, 'fallback');
  assert.equal(result.rows.at(-1).charged, 0);
  assert.equal(result.rows.at(-1).error, 'budget_exceeded');
  assert.equal(runs.length, 1);
  assert.equal(result.charged, 17);
  assert.deepEqual(g.state, before);
});

test('a hearing lost after delivery survives another conversation and counts its original key once', async () => {
  const { g, sdk, execute } = fixture();
  enter(g);
  ticks(g, 120);
  const attemptKeys = [];
  let online = false;
  const accepted = [];
  sdk.context.instances = async () => [{ context: 'table', instance: '', source: 'card' }];
  sdk.context.list = async (context) => ({ entries: context === 'table' ? structuredClone(accepted) : [], nextAfterSeq: 0 });
  const run = sdk.context.run;
  sdk.context.run = async (id, vars, opts) => {
    attemptKeys.push(opts.idempotencyKey);
    if (!accepted.length) accepted.push({ seq: 1, callId: 'example', role: 'user', vars: structuredClone(vars) });
    if (!online) throw new Error('connection lost after send');
    return run(id, vars, opts);
  };
  const result = await execute(await planHearing(g, 'table', ''));
  assert.equal(result.rows.at(-1).status, 'unknown');
  assert.equal(g.state.calls, 0);
  assert.equal(g.turn.pending()?.state, 'in-flight');
  const other = fixture();
  other.sdk.save = sdk.save;
  other.sdk.archive.list = async () => ({ items: [{ id: 'other', isCurrent: true }] });
  other.sdk.history.list = async () => ({
    conversationKey: 'other', revision: '1', complete: true, items: [],
  });
  const second = hearingSession(createGame, guild, other.sdk);
  assert.equal(await second.game.save.restore(), false);
  assert.equal(second.game.turn.pending(), null);
  second.game.save.startNew('other-seed');
  enter(second.game);
  ticks(second.game, 120);
  const secondQuote = await planHearing(second.game, 'table', '');
  assert.equal((await second.execute(secondQuote)).rows[0].status, 'applied');
  assert.equal(other.runs.length, 1);
  const calls = trackContext(sdk.context);
  const reopened = hearingSession(createGame, guild, sdk);
  online = true;
  await reopened.game.save.restore();
  assert.equal(recoveryAction((await reopened.execute()).rows), 'check');
  assert.deepEqual(calls, []);
  const attempts = attemptKeys.length;
  assert.equal((await reopened.execute(undefined, { manual: true })).charged, 17);
  assert.equal(attemptKeys.length, attempts + 1);
  assert.equal(await reopened.execute(), null);
  assert.ok(attemptKeys[0] && attemptKeys.length >= 2);
  assert.equal(new Set(attemptKeys).size, 1);
  assert.equal(reopened.game.state.calls, 1);
  assert.equal(reopened.game.state.minutes.length, 1);
  assert.equal(reopened.game.turn.pending(), null);
});

test('one night uses six save writes without a delay or a write for an estimate', { timeout: 5000 }, async () => {
  const { g, sdk, execute, runs } = fixture();
  let writes = 0;
  const save = sdk.save.set;
  sdk.save.set = async (...args) => {
    writes++;
    return save(...args);
  };
  const run = sdk.context.run;
  sdk.context.run = async (...params) => {
    const response = await run(...params);
    response.toolCall.args.votes = votes;
    return response;
  };
  enter(g);
  doIt(g, 'plant', { who: 'knight' });
  ticks(g, 120);
  for (const [i, id] of ['table', 'cook', 'seer'].entries()) {
    const plan = await planHearing(g, id, id === 'table' ? '' : '沒有。');
    assert.equal(writes, i * 2);
    assert.equal(plan.maxCharge, 50);
    assert.equal((await execute(plan)).rows[0].status, 'applied');
    assert.equal(writes, 2 * (i + 1));
    assert.equal(runs.length, i + 1);
  }
  const reopened = hearingSession(createGame, guild, sdk);
  assert.equal(await reopened.game.save.restore(), true);
  assert.deepEqual(reopened.game.state, g.state);
  assert.equal(g.state.phase, 'interval');
});

test('a rate-limited batch reports the wait and cannot start itself after reopening', async () => {
  const { g, sdk, runs, execute } = fixture();
  enter(g);
  ticks(g, 120);
  let opens = 0;
  sdk.batch.open = async () => {
    opens++;
    throw Object.assign(new Error('Limited'), { code: 'RATE_LIMITED', data: { retryAfter: 2.1 } });
  };
  const reply = await execute(await planHearing(g, 'table', ''));
  assert.equal(reply.rows[0].status, 'stopped');
  assert.equal(reply.rows[0].error, 'RATE_LIMITED');
  assert.equal(reply.rows[0].retryAfter, 3);
  const reloaded = hearingSession(createGame, guild, sdk);
  assert.equal(await reloaded.game.save.restore(), true);
  assert.equal(await reloaded.execute(), null);
  assert.equal(opens, 1);
  assert.equal(runs.length, 0);
  assert.equal(reloaded.game.state.phase, 'table');
});

test('a paused context never retries or counts a statement without another confirmation', async () => {
  const { g, sdk, execute } = fixture();
  enter(g);
  ticks(g, 120);
  let attempts = 0;
  sdk.context.run = async () => {
    attempts++;
    throw Object.assign(new Error('Paused'), { code: 'PAUSED', retryAfter: 7 });
  };
  const refused = await execute(await planHearing(g, 'table', ''));
  assert.equal(refused.rows[0].retryAfter, 7);
  assert.equal(refused.rows[0].error, 'PAUSED');
  assert.equal(g.state.calls, 0);
  assert.equal(await execute(), null);
  assert.equal(attempts, 1);
});

test('only the player can check an admitted hearing again after a refused lookup', async () => {
  const { g, sdk, execute } = fixture();
  enter(g);
  ticks(g, 120);
  const keys = [];
  const entries = [];
  const run = sdk.context.run;
  sdk.context.instances = async () => [{ context: 'table', instance: '', source: 'card' }];
  sdk.context.list = async (context) => ({ entries: context === 'table' ? structuredClone(entries) : [], nextAfterSeq: 0 });
  sdk.context.run = async (id, vars, opts) => {
    keys.push(opts.idempotencyKey);
    if (keys.length === 1) {
      entries.push({ seq: 1, callId: 'accepted', role: 'user', vars: structuredClone(vars) });
      throw new Error('Connection lost after admission');
    }
    if (keys.length === 2) throw Object.assign(new Error('Paused'), { code: 'PAUSED', retryAfter: 5 });
    return run(id, vars, opts);
  };
  assert.equal((await execute(await planHearing(g, 'table', ''))).rows.at(-1).status, 'unknown');
  const calls = trackContext(sdk.context);
  const paused = await execute();
  assert.equal(paused.rows.at(-1).retryAfter, 5);
  assert.equal(recoveryAction(paused.rows), 'check');
  const reopened = hearingSession(createGame, guild, sdk);
  await reopened.game.save.restore();
  assert.equal((await reopened.execute()).rows.at(-1).status, 'unknown');
  assert.equal(reopened.game.state.calls, 0);
  assert.equal(keys.length, 2);
  assert.deepEqual(calls, []);
  const checked = await reopened.execute(undefined, { manual: true });
  assert.equal(checked.rows.at(-1).status, 'applied');
  assert.ok(keys[0]);
  assert.deepEqual(keys, [keys[0], keys[0], keys[0]]);
  assert.equal(checked.charged, 17);
  assert.equal(reopened.game.state.calls, 1);
  assert.equal(reopened.game.turn.pending(), null);
  assert.equal(await reopened.execute(), null);
});

test('a stale meeting asks for reload and never replaces a later paid statement', async () => {
  const { g, sdk, execute, runs } = fixture();
  enter(g);
  ticks(g, 120);
  const entries = [];
  let stale;
  sdk.context.instances = async () => [...new Set(entries.map(e => e.context))].map(context => ({
    context, instance: '', source: 'card',
  }));
  sdk.context.list = async (context) => ({
    entries: structuredClone(entries.filter(e => e.context === context)), nextAfterSeq: 0,
  });
  const run = sdk.context.run;
  sdk.context.run = async (context, vars, opts) => {
    if (!stale) stale = new Map(sdk.save.keys().map(k => [k, structuredClone(sdk.save.get(k))]));
    const callId = 'statement-' + entries.length;
    entries.push({ context, callId, seq: 1, role: 'user', vars: structuredClone(vars) });
    const response = await run(context, vars, opts);
    entries.push({ context, callId, seq: 2, role: 'assistant', settled: response.settled });
    if (context !== 'table') response.toolCall.args = { ...reply, votes };
    return { ...response, callId };
  };
  assert.equal((await execute(await planHearing(g, 'table', ''))).rows.at(-1).status, 'applied');
  assert.equal((await execute(await planHearing(g, 'seer', '我一直在廚房。'))).rows.at(-1).status, 'applied');
  assert.equal(g.state.calls, 2);
  const writes = [];
  const listeners = new Map();
  const old = hearingSession(createGame, guild, {
    ...sdk,
    on: (event, fn) => listeners.set(event, fn),
    save: {
      keys: () => [...stale.keys()],
      get: k => stale.get(k),
      set: async k => writes.push(k),
      remove: async k => writes.push(k),
    },
  });
  const calls = trackContext(sdk.context);
  await old.game.save.restore();
  assert.equal(recoveryAction((await old.execute()).rows), 'check');
  assert.deepEqual(calls, []);
  assert.deepEqual(writes, []);
  const result = await old.execute(undefined, { manual: true });
  assert.ok(calls.includes('list'));
  assert.equal(result.rows.at(-1).error, 'newer_progress');
  listeners.get('conversation:switch')({ conversationId: 'other' });
  assert.equal(await old.game.save.restore(), false);
  assert.equal(recoveryAction([], old.game.locked), 'reload');
  listeners.get('back')();
  assert.equal(recoveryAction([], old.game.locked), 'reload');
  assert.equal(old.game.save.startNew(), false);
  assert.deepEqual(writes, []);
  assert.equal(runs.length, 2);
  calls.length = 0;
  const fresh = hearingSession(createGame, guild, sdk);
  assert.equal(await fresh.game.save.restore(), true);
  assert.equal(await fresh.execute(), null);
  assert.deepEqual(calls, []);
  assert.equal(fresh.game.state.calls, 2);
  assert.equal(recoveryAction([], fresh.game.locked), null);
  assert.equal(recoveryAction(result.rows), 'reload');
});

test('missing paid history blocks the next hearing without a useless settlement check', async () => {
  const { g, sdk, execute, runs } = fixture();
  enter(g);
  ticks(g, 120);
  const history = [];
  sdk.context.instances = async () => history.length ? [{ context: 'table', instance: '', source: 'card' }] : [];
  sdk.context.list = async (context) => ({ entries: context === 'table' ? structuredClone(history) : [], nextAfterSeq: 0 });
  const run = sdk.context.run;
  sdk.context.run = async (context, vars, opts) => {
    const callId = 'table-first';
    const response = await run(context, vars, opts);
    history.push(
      { seq: 1, callId, role: 'user', vars: structuredClone(vars) },
      { seq: 2, callId, role: 'assistant', settled: response.settled },
    );
    return { ...response, callId };
  };
  assert.equal((await execute(await planHearing(g, 'table', ''))).rows.at(-1).status, 'applied');
  history.length = 0;
  const effects = [];
  sdk.batch.open = async () => { effects.push('open'); return { batchId: 'unexpected' }; };
  sdk.save.set = async () => effects.push('write');
  sdk.save.remove = async () => effects.push('remove');
  const calls = trackContext(sdk.context);
  const page = hearingSession(createGame, guild, sdk);
  assert.equal(await page.game.save.restore(), true);
  assert.equal(await page.execute(), null);
  assert.deepEqual(calls, []);
  const result = await page.execute(await planHearing(page.game, 'seer', '我在廚房。'));
  assert.equal(page.game.turn.pending(), null);
  assert.equal(page.game.state.calls, 1);
  assert.equal(runs.length, 1);
  assert.deepEqual(effects, []);
  assert.equal(recoveryAction(result.rows, page.game.locked), 'unverified');
  assert.equal(recoveryAction([], page.game.locked), 'unverified');

  const leaving = hearingSession(createGame, guild, sdk).game;
  assert.equal(await leaving.save.restore(), true);
  const locks = [];
  leaving.on('turn:needs-attention', () => locks.push(leaving.locked));
  assert.ok(leaving.dispatch('leave', {}).ok);
  assert.equal((await leaving.save.checkpoint()).ok, false);
  assert.deepEqual(locks, ['progress_unverified']);
  assert.equal(leaving.save.startNew(), false);
  assert.deepEqual(effects, []);
  assert.equal(runs.length, 1);
});

test('unquoted hearing proceeds directly without batch.open or pre-step quote', async () => {
  const { g, sdk, execute, runs } = fixture();
  enter(g);
  ticks(g, 120);
  sdk.context.quoteMany = async () => [{ ok: false, code: 'NETWORK' }];
  sdk.context.quote = async () => { throw new Error('quote should not be called'); };
  sdk.batch.open = async () => { throw new Error('batch.open should not be called'); };
  const plan = await planHearing(g, 'table', '');
  const result = await execute({ plan, maxCharge: null, expectedCharge: null, unquoted: true });
  assert.equal(result.rows.at(-1).status, 'applied');
  assert.equal(runs.length, 1);
});
