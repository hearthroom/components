// Verification: a mid-match save from the old wolf6 (main) resumed with the new card plays to the
// end with every seat knowing its role and the match so far; the next match uses the card stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { createGame } from '../components/game-core/src/index.mjs';
import { withChannel, estimateTokens } from '../components/game-core/test/support/channel-sdk.mjs';
import { makeWolf, current, autoMove, aliveIds, isWolf, AI_CONTEXTS, TOOLS } from '../cards/wolf6/rules.mjs';
import { makeWolf as makeOld, current as currentOld, autoMove as autoOld } from './fixtures/wolf6-rules-before-stream.mjs';

const ok = (r) => (assert.ok(r.ok, r.error), r);
function humanStep(g, cur) {
  const s = g.state; const a = cur(s);
  const others = aliveIds(s).filter((id) => id !== s.human);
  if (a.kind === 'night') {
    const st = s.night.step;
    if (st === 'wolves') return ok(g.dispatch('night_choice', { use: 'kill', target: others.find((id) => !isWolf(s.secret.roles[id])) }));
    if (st === 'seer') return ok(g.dispatch('night_choice', { use: 'check', target: others[0] }));
    return ok(g.dispatch('night_choice', { use: 'pass', target: null }));
  }
  if (a.kind === 'run') return ok(g.dispatch('run', { join: false }));
  if (a.kind === 'speak') return ok(g.dispatch('speak', { text: '我先聽聽大家的。' }));
  if (a.kind === 'vote') return ok(g.dispatch('vote', { target: null }));
  return ok(g.dispatch(a.kind, {}));
}

test('an old mid-match save plays to the end with seats that know their role; the next match is on the stream', async () => {
  const realNow = Date.now; let clock = realNow(); Date.now = () => (clock += 2100);
  try {
    const stored = new Map(); const sent = []; const g0 = {};
    const base = {
      capabilities: () => ({ contexts: true }),
      archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
      history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
      save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
      batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
      context: { instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
        run: async (id, vars, o) => { sent.push({ id, vars: structuredClone(vars), tool: o.tool, phase: g0.phase });
          const move = (g0.old ? autoOld : autoMove)(g0.g.state);
          return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: o.tool === 'move' ? { kind: (vars.now ?? vars).task, note: '', ...move.args } : move.args } }; } },
    };
    const read = (f) => JSON.parse(readFileSync(new URL(`../cards/wolf6/${f}`, import.meta.url), 'utf8'));
    const contexts = AI_CONTEXTS.map((id) => read(`contexts/${id}.json`));
    const overhead = estimateTokens(JSON.stringify(read(contexts[0].preset))) + Math.max(...Object.values(TOOLS).map((x) => estimateTokens(JSON.stringify(x))));
    const sdk = withChannel(base, { contexts, overhead });
    const play = async (g, cur, until) => {
      for (let i = 0; i < 3000 && !until(g.state); i++) {
        const a = cur(g.state);
        if (a.seat === g.state.human) { humanStep(g, cur); continue; }
        ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
        const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${g.state.ctx[a.seat]}` })]);
        assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
        const run = sdk.channelHost.lastRun;
        heardLog.push({ phase: g0.phase, seat: a.seat, id: run.id, input: run.input,
          heard: [...run.history.map((h) => h.content), run.input].join('\n'), used: run.used });
      }
    };
    const heardLog = [];
    // The old card: deal, play into day 1, save mid-match.
    g0.old = true; g0.phase = 'old';
    let g = createGame(makeOld(T), sdk, { seed: 'owner', slots: true }); g0.g = g;
    await g.save.restore(); g.save.startNew();
    ok(g.dispatch('deal', { players: 9, level: 'standard', prefer: 'villager', lang: 'zh-Hant' }));
    await play(g, currentOld, (s) => s.phase === 'day' && s.day >= 1 && s.table.events.some((e) => e.kind === 'speech'));
    await g.save.checkpoint();
    assert.equal(g.state.table.channel, undefined, 'the old card saved a table without the stream');
    // A line every seat saw before the save: the first public event with words.
    const early = g.state.table.events.find((e) => e.channel === 'public' && e.text && e.text.length > 8).text;
    // The new card resumes it and plays to the end.
    g0.old = false; g0.phase = 'resumed';
    g = createGame(makeWolf(T), sdk, { seed: 'owner', slots: true }); g0.g = g;
    assert.equal(await g.save.restore(), true);
    assert.equal(g.state.phase, 'day');
    await play(g, current, (s) => s.phase === 'end');
    assert.equal(g.state.phase, 'end', 'the old match reached its end');
    const resumed = sent.filter((x) => x.phase === 'resumed');
    assert.ok(resumed.length > 5);
    for (const x of resumed) {
      const decl = contexts[AI_CONTEXTS.indexOf(x.id)];
      for (const k of decl.input.schema.required ?? []) assert.ok(k in x.vars, `${x.id} requires ${k}`);
    }
    // What the model really reads (history the platform keeps + this call's input).
    const seen = heardLog.filter((x) => x.phase === 'resumed');
    assert.equal(seen.length, resumed.length);
    const esc = early.replace(/[\\"]/g, (c) => '\\' + c);
    for (const x of seen) {
      const role = g.state.secret.roles[x.seat];
      assert.ok(x.input.includes(`"role":"${role}"`) || x.input.includes(`\\"role\\":\\"${role}\\"`), `${x.seat} is told it is ${role} on this turn`);
      const times = x.heard.split(early).length - 1 || x.heard.split(esc).length - 1;
      assert.ok(times >= 1, `${x.seat} reads what happened before the save`);
      assert.ok(times <= 1, `${x.seat} reads it once, not ${times} times`);
    }
    const top = Math.max(...seen.map((x) => x.used));
    // Play again: the next match is on the stream.
    g0.phase = 'next';
    ok(g.dispatch('deal', { players: 9, level: 'standard', prefer: 'villager', lang: 'zh-Hant' }));
    assert.ok(Number.isSafeInteger(g.state.table.channel), 'the next match records to the stream');
    const before = sdk.channelHost.stats.appends;
    await play(g, current, (s) => s.phase === 'day');
    assert.ok(sdk.channelHost.stats.appends > before, 'the stream was written');
    const next = sent.filter((x) => x.phase === 'next');
    assert.ok(next.length > 0 && next.every((x) => !('chronicle' in x.vars) && !('delta' in x.vars)), 'stream seats get only this turn');
    if (process.env.WOLF_TRACE) console.log('OLDSAVE', JSON.stringify({ resumedCalls: resumed.length, top, nextCalls: next.length, appends: sdk.channelHost.stats.appends }));
  } finally { Date.now = realNow; }
});
