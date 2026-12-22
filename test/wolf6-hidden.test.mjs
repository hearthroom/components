// An AI seat's own record holds its role, its night pick and its notes, so the play page must not
// list it for the player. Hiding a seat also takes it off sdk.context.instances(): the game then
// finds the seat's record by asking for it directly, and a cut-off turn must still be picked up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { createGame } from '../components/game-core/src/index.mjs';
import { makeWolf, current, autoMove, AI_CONTEXTS, ADVISOR } from '../cards/wolf6/rules.mjs';

const read = (id) => JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url), 'utf8'));
const ok = (r) => (assert.ok(r.ok, r.error), r);

test('the player cannot open an AI seat\'s record; the advisor\'s, which is the player\'s own, stays open', () => {
  const declared = JSON.parse(readFileSync(new URL('../cards/wolf6/card.json', import.meta.url), 'utf8'));
  assert.equal(AI_CONTEXTS.length, 11);
  for (const id of AI_CONTEXTS) assert.equal(read(id).visible, false, id);
  assert.equal(read(ADVISOR).visible, true);
  assert.ok(!JSON.stringify(declared).includes('"visible":true'), 'card.json declares no context of its own');
});

// The platform's side: the listing leaves hidden seats out, and a seat with no record yet refuses a read.
function platform(shown) {
  const stored = new Map();
  const records = new Map();
  const listeners = new Map();
  const host = { offline: false, runs: [], stored, records, close: () => { for (const f of listeners.get('dispose') ?? []) f({}); listeners.clear(); } };
  let n = 0;
  const key = (id, instance) => JSON.stringify([id, instance ?? '']);
  host.sdk = {
    capabilities: () => ({ contexts: true }),
    on: (name, f) => { listeners.set(name, [...(listeners.get(name) ?? []), f]); return () => {}; },
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [...records.keys()].map((k) => JSON.parse(k)).filter(([id]) => shown(id)).map(([context, instance]) => ({ context, instance, source: 'card' })),
      list: async (id, o = {}) => {
        const rows = records.get(key(id, o.instance));
        if (!rows) throw Object.assign(new Error('no record'), { code: 'CONTEXT_UNAVAILABLE' });
        const entries = rows.filter((e) => e.seq > (o.afterSeq ?? 0)).slice(0, o.limit ?? 100);
        return { entries: structuredClone(entries), nextAfterSeq: entries.at(-1)?.seq ?? o.afterSeq ?? 0 };
      },
      quote: async () => ({ maxCharge: 5 }), quoteMany: async (r) => r.map(() => ({ maxCharge: 5 })),
      run: async (id, vars, o) => {
        const k = key(id, o.instance);
        if (!records.has(k)) records.set(k, []);
        const rows = records.get(k);
        // The same request again gets the answer already paid for.
        let asked = rows.find((e) => e.role === 'user' && e.request === o.idempotencyKey);
        if (!asked) {
          host.runs.push(id);
          asked = { role: 'user', seq: rows.length + 1, callId: `call-${++n}`, request: o.idempotencyKey, vars: structuredClone(vars) };
          rows.push(asked);
        }
        // The line drops while the seat is still thinking: the request is in, the answer is not.
        if (host.offline) throw Object.assign(new Error('Connection dropped'), { code: 'NETWORK' });
        let row = rows.find((e) => e.role === 'assistant' && e.callId === asked.callId);
        if (!row) {
          const { args } = autoMove(host.game.state);
          row = { role: 'assistant', seq: rows.length + 1, callId: asked.callId, status: 'complete', settled: true, charged: 1,
            toolCall: { valid: true, name: o.tool, args: { kind: (vars.now ?? vars).task, note: '', ...args } } };
          rows.push(row);
        }
        return { status: 'complete', text: '', charged: 1, settled: true, callId: row.callId, toolCall: structuredClone(row.toolCall) };
      },
    },
  };
  return host;
}

for (const [name, shown] of [
  ['a new match, every seat hidden', () => false],
  ['a match begun before, some seats still listed', (id) => Number(id.slice(3)) % 2 === 1],
]) {
  test(`a turn cut off mid-answer is picked up after a reload, once: ${name}`, async () => {
    const host = platform(shown);
    const start = () => (host.game = createGame(makeWolf(T), host.sdk, { seed: 'hidden' }));
    let g = start();
    assert.equal(await g.save.startNew('hidden'), true);
    ok(g.dispatch('deal', { players: 6, level: 'easy', prefer: 'villager', lang: 'zh-Hant' }));
    let cuts = 0;
    for (let i = 0; i < 60 && cuts < 4 && g.state.phase !== 'end'; i++) {
      const a = current(g.state);
      if (a.seat === g.state.human) {
        ok(a.kind === 'speak' ? g.dispatch('speak', { text: '先聽大家說。' }) : g.dispatch('vote', { target: null }));
        continue;
      }
      ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
      const step = T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${g.state.ctx[a.seat]}` });
      const calls = host.runs.length;
      host.offline = i % 2 === 1;
      const r = await g.turn.run([step]);
      if (!host.offline) { assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1))); continue; }
      cuts++;
      assert.equal(r.rows.at(-1).status, 'unknown');
      const waiting = g.state.table.nextSeq;
      host.close();
      g = start();
      assert.equal(await g.save.restore(), true);
      assert.equal(g.turn.pending()?.state, 'in-flight');
      host.offline = false;
      const back = await g.turn.resume({ manual: true });
      assert.equal(back.rows.at(-1).status, 'applied', JSON.stringify(back.rows.at(-1)));
      assert.equal(g.locked ?? null, null);
      assert.equal(host.runs.length, calls + 1, 'the seat was asked, and charged, once');
      assert.ok(g.state.table.nextSeq > waiting, 'the answer landed');
    }
    assert.equal(cuts, 4);
  });
}

// The platform decides whether a record is listed when the record is made, and never again. A seat
// that kept its record from an earlier match would stay listed, so a new match opens new ones.
const seatKeys = (s) => Object.fromEntries(s.table.seats.filter((x) => !x.isHuman).map((x) => [x.contextId, x.instanceKey]));
const deal = (g, players = 12) => ok(g.dispatch('deal', { players, level: 'standard', prefer: 'villager', lang: 'en' }));

test('a match dealt now uses records no earlier version made, the same ones every match', () => {
  const g = createGame(makeWolf(T), platform(() => false).sdk, { seed: 'keys' });
  deal(g);
  const first = seatKeys(g.state);
  assert.equal(Object.keys(first).length, 11);
  assert.equal(new Set(Object.values(first)).size, 11);
  for (const [id, key] of Object.entries(first)) {
    assert.notEqual(key, T.channelInstanceKey(id));
    assert.match(key, /^[A-Za-z0-9_-]{1,64}$/);
  }
  // A key per match would run into the platform's cap on records in one conversation.
  const next = JSON.parse(JSON.stringify(g.state));
  next.phase = 'end';
  makeWolf(T).commands.deal.apply(next, { players: 12, level: 'standard', prefer: 'villager', lang: 'en' }, { rng: { int: () => 0 } });
  assert.equal(next.match, 2);
  assert.deepEqual(seatKeys(next), first);
});

test('a match begun before keeps the records it began with, through a reload and a save loaded again', async () => {
  const host = platform((id) => id !== 'ai_1');
  const g = (host.game = createGame(makeWolf(T), host.sdk, { seed: 'before' }));
  assert.equal(await g.save.startNew('before'), true);
  deal(g, 6);
  const old = JSON.parse(JSON.stringify(g.state));
  for (const seat of old.table.seats) if (!seat.isHuman) seat.instanceKey = T.channelInstanceKey(seat.contextId);
  const before = seatKeys(old);
  const wolf = makeWolf(T);
  const loaded = wolf.branch(JSON.parse(JSON.stringify(old)), { execution: 'loaded-again', channels: true });
  assert.deepEqual(seatKeys(loaded), before);
  const a = current(loaded);
  if (a.seat !== loaded.human) {
    wolf.commands.begin_turn.apply(loaded, { seatId: a.seat });
    const step = T.attachTable(loaded.table).buildTurnStep(a.seat, { step: `${a.kind}_${loaded.ctx[a.seat]}` });
    assert.equal(step.instance, before[loaded.ctx[a.seat]]);
  }
  assert.deepEqual(seatKeys(loaded), before);
  host.close();
});
