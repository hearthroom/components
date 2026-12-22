// Matches played one after another in the same chat: a new match, or an earlier save loaded, must
// be able to take its next paid AI turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { createGame } from '../components/game-core/src/index.mjs';
import { withChannel } from '../components/game-core/test/support/channel-sdk.mjs';
import { makeWolf, current, autoMove, AI_CONTEXTS } from '../cards/wolf6/rules.mjs';

const ok = (r) => (assert.ok(r.ok, r.error), r);
const read = (f) => JSON.parse(readFileSync(new URL(`../cards/wolf6/${f}`, import.meta.url), 'utf8'));

function world() {
  const stored = new Map(); const w = { stored, calls: 0, game: null };
  w.sdk = withChannel({
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { limits: () => ({ maxKeys: 10, maxValueBytes: 1048576, maxTotalBytes: 1048576 }),
      keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, structuredClone(v)), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: { instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
      run: async (_id, vars, o) => {
        w.calls += 1; const { task } = vars.now ?? vars;
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool,
          args: { kind: task, ...autoMove(w.game.state).args, note: '', ...(task === 'speak' ? { speech: 'A line.' } : {}) } } };
      } },
  }, { contexts: AI_CONTEXTS.map((id) => read(`contexts/${id}.json`)) });
  // The platform lists a seat's calls only while they are on the stream's current branch: a new
  // match empties the stream, a loaded save moves it back, and the calls after that point go.
  const { channel, context } = w.sdk; const marks = new Map(); let calls = []; let seq = 0;
  const mine = (id, { instance = '' } = {}) => calls.filter((c) => c.id === id && c.instance === instance);
  w.sdk = Object.assign(Object.create(w.sdk), {
    channel: { ...channel,
      checkpoint: async () => { const r = await channel.checkpoint(); marks.set(r.token, calls); return r; },
      restore: async (t) => { const r = await channel.restore(t); calls = t === null ? [] : marks.get(t); return r; } },
    context: Object.assign(Object.create(context), {
      instances: async () => [...new Map(calls.map((c) => [`${c.id} ${c.instance}`, { context: c.id, instance: c.instance, source: 'card' }])).values()],
      list: async (id, o = {}) => {
        const own = mine(id, o); if (!own.length) throw Object.assign(new Error('no such context'), { code: 'CONTEXT_UNAVAILABLE' });
        return { entries: own.flatMap((c) => c.entries).filter((e) => e.seq > (o.afterSeq ?? 0)).slice(0, o.limit ?? 50), nextAfterSeq: null };
      },
      run: async (id, vars, o = {}) => {
        const r = await context.run(id, vars, o); const callId = `call-${seq += 1}`;
        calls = [...calls, { id, instance: o.instance ?? '', entries: [{ role: 'user', seq: seq += 1, callId, vars: structuredClone(vars), content: '', settled: true },
          { role: 'assistant', seq: seq += 1, callId, status: 'complete', settled: true, charged: 1, content: '', toolCall: r.toolCall }] }];
        return { ...r, callId };
      } }),
  });
  return w;
}
async function aiTurns(g, n) {
  for (let done = 0, i = 0; done < n; i += 1) {
    assert.ok(i < 100); const s = g.state; const a = current(s);
    if (a.seat === s.human) {
      ok(a.kind === 'night' ? g.dispatch('night_choice', { use: 'pass', target: null }) : a.kind === 'run' ? g.dispatch('run', { join: false }) : a.kind === 'speak' ? g.dispatch('speak', { text: 'Mine.' })
        : a.kind === 'vote' ? g.dispatch('vote', { target: null }) : g.dispatch('choose', a.why === 'direction' ? { target: null, dir: 1 } : { target: null }));
      continue;
    }
    ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
    const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${s.ctx[a.seat]}` })]);
    assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1))); done += 1;
    await g.save.checkpoint(); // as the core does when the page is hidden
  }
}
const deal = (g) => ok(g.dispatch('deal', { players: 9, level: 'standard', prefer: 'villager', lang: 'en' }));
async function opened(run) {
  const realNow = Date.now; let clock = realNow(); Date.now = () => (clock += 2100);
  try {
    const w = world(); const g = createGame(makeWolf(T), w.sdk, { seed: 'one', slots: true }); w.game = g;
    await g.save.restore(); assert.equal(g.save.startNew('one'), true); deal(g); await aiTurns(g, 4);
    await run(w, g);
  } finally { Date.now = realNow; }
}

test('another match in the same chat takes its AI turns', () => opened(async (w, g) => {
  assert.equal(g.save.startNew('two'), true); deal(g); await aiTurns(g, 4);
}));
test('and so does one after that, and one started after the page was opened again', () => opened(async (w, g) => {
  assert.equal(g.save.startNew('two'), true); deal(g); await aiTurns(g, 2);
  const n = createGame(makeWolf(T), w.sdk, { seed: 'three', slots: true }); w.game = n;
  assert.equal(await n.save.restore(), true); await aiTurns(n, 2);
  assert.equal(n.save.startNew('three'), true); deal(n); await aiTurns(n, 4);
}));
test('an earlier save loaded in the same chat goes on', () => opened(async (w, g) => {
  const key = await g.slots.saveAs(undefined, { label: 'kept' }); const at = g.state.table.seq; await aiTurns(g, 3);
  await g.slots.load(key); assert.equal(g.state.table.seq, at); await aiTurns(g, 3);
}));
