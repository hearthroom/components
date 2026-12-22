// The pack's night: what each wolf hears of it before its next move, and who opens the talk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { withChannel } from '../components/game-core/test/support/channel-sdk.mjs';
import { makeWolf, AI_CONTEXTS, aliveIds, autoMove, current, isWolf } from '../cards/wolf6/rules.mjs';

const ok = (r) => (assert.ok(r.ok, r.error), r);
const contexts = AI_CONTEXTS.map((id) => JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url), 'utf8')));

// Plays through real seat calls until `nights` nights and the first moves after them are over.
// Returns every AI call in order with all the text that seat was sent.
async function played({ prefer, nights = 4 }) {
  const realNow = Date.now; let clock = realNow(); Date.now = () => (clock += 2100);
  try {
    const stored = new Map(); let g;
    const sdk = withChannel({
      capabilities: () => ({ contexts: true }),
      archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
      history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
      save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
      batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
      context: { instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
        run: async (_id, vars, o) => {
          const s = g.state; const args = { ...autoMove(s).args };
          if (vars.task === 'night' && s.night.step === 'wolves') args.say = `night ${s.day} from ${vars.seatId}`;
          return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { kind: vars.task, ...args, note: '' } } };
        } },
    }, { contexts });
    g = createGame(makeWolf(T), sdk, { seed: 'pack', slots: true });
    await g.save.restore();
    assert.equal(g.save.startNew('pack'), true);
    ok(g.dispatch('deal', { players: 12, level: 'standard', prefer, lang: 'en' }));
    const calls = []; const packs = {};
    for (let i = 0; i < 2000 && g.state.phase !== 'end' && g.state.day <= nights; i++) {
      const s = g.state; const a = current(s); const me = a.seat;
      if (a.kind === 'night' && s.night.step === 'wolves') packs[s.day] ??= [...s.secret.pending];
      if (me === s.human) {
        const other = aliveIds(s).find((id) => id !== me && !isWolf(s.secret.roles[id]));
        if (a.kind === 'night') ok(g.dispatch('night_choice', s.night.step === 'wolves' ? { use: 'kill', target: other, say: `night ${s.day} from ${me}` } : { use: 'pass', target: null }));
        else if (a.kind === 'run') ok(g.dispatch('run', { join: false }));
        else if (a.kind === 'speak') ok(g.dispatch('speak', { text: 'Listening.' }));
        else if (a.kind === 'vote') ok(g.dispatch('vote', { target: null }));
        else ok(g.dispatch('choose', a.why === 'direction' ? { target: null, dir: 1 } : { target: null }));
        continue;
      }
      ok(g.dispatch('begin_turn', { seatId: me }, { source: 'system' }));
      const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(me, { step: `${a.kind}_${s.ctx[me]}` })]);
      assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
      const run = sdk.channelHost.lastRun;
      calls.push({ seat: me, day: s.day, kind: a.kind, why: a.why, heard: [...run.history.map((h) => h.content), run.input].join('\n') });
    }
    return { calls, packs, roles: g.state.secret.roles, human: g.state.human };
  } finally { Date.now = realNow; }
}

test('before its first move after a night, every living wolf has heard the whole night: each line, each wish and the seat attacked; a good seat hears none of it', async () => {
  for (const prefer of ['villager', 'wolf']) {
    const { calls, packs, roles } = await played({ prefer });
    let checked = 0;
    for (const [day, pack] of Object.entries(packs)) {
      for (const seat of pack) {
        const next = calls.find((c) => c.seat === seat && c.day === Number(day) && c.kind !== 'night');
        if (!next) continue; // the player, or a wolf that went out first
        if (day === '1') assert.deepEqual([next.kind, next.why], ['run', 'run'], 'on day 1 that is the choice to run');
        for (const mate of pack) {
          assert.ok(next.heard.includes(`night ${day} from ${mate}`), `${seat} hears ${mate} on night ${day}`);
          if (mate !== seat) assert.match(next.heard, new RegExp(`D${day} night \\[wolves\\] ${mate} pick`), `${seat} hears whom ${mate} wanted`);
        }
        assert.match(next.heard, new RegExp(`D${day} night \\[wolves\\] \\S+ .*The pack attacks `), `${seat} hears the seat attacked on night ${day}`);
        checked++;
      }
    }
    assert.ok(checked >= 9, `${checked} wolf mornings checked`);
    for (const c of calls.filter((x) => !isWolf(roles[x.seat]))) assert.ok(!/\[wolves\]|night \d from seat_|The pack attacks/.test(c.heard), `${c.seat} hears no pack talk`);
  }
});

test('another wolf opens the pack\'s talk each night, in seat order from there; a wolf player still answers last', async () => {
  const ai = await played({ prefer: 'villager' });
  const first = Object.values(ai.packs).map((p) => p[0]);
  assert.equal(new Set(first.slice(0, 4)).size, 4, `four wolves, four nights: ${first}`);
  const { packs, human } = await played({ prefer: 'wolf' });
  const leads = Object.values(packs).map((p) => p[0]);
  assert.equal(new Set(leads.slice(0, 3)).size, 3, `three AI wolves, three nights: ${leads}`);
  for (const pack of Object.values(packs)) assert.equal(pack.at(-1), human);
});

test('when a wolf goes out, the next night opens with the wolf after last night\'s, never the same one twice running', () => {
  const g = createGame(makeWolf(T), {}, { seed: 'out' });
  ok(g.dispatch('deal', { players: 12, level: 'standard', prefer: 'villager', lang: 'en' }));
  let last = null; let seen = 0; let day = 0;
  for (let i = 0; i < 3000 && g.state.phase !== 'end'; i++) {
    const s = g.state; const a = current(s);
    if (a.kind === 'night' && s.night.step === 'wolves' && s.day !== day) {
      day = s.day;
      if (last && aliveIds(s).filter((id) => isWolf(s.secret.roles[id])).length > 1) { assert.notEqual(a.seat, last); seen++; }
      last = a.seat;
    }
    if (a.seat === s.human) {
      if (a.kind === 'night') ok(g.dispatch('night_choice', { use: 'pass', target: null }));
      else if (a.kind === 'run') ok(g.dispatch('run', { join: false }));
      else if (a.kind === 'speak') ok(g.dispatch('speak', { text: 'Listening.' }));
      else if (a.kind === 'vote') ok(g.dispatch('vote', { target: null }));
      else ok(g.dispatch('choose', a.why === 'direction' ? { target: null, dir: 1 } : { target: null }));
      continue;
    }
    ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
    const wolf = s.day > 1 && a.kind === 'vote' && s.step.cands.find((id) => isWolf(s.secret.roles[id]) && id !== a.seat);
    const m = wolf ? { name: 'move', args: { kind: 'vote', target: wolf, note: '' } } : autoMove(s);
    ok(g.dispatch(m.name, m.args, { source: m.name === 'move' ? 'model' : 'system' }));
  }
  assert.ok(seen >= 2, `${seen} nights compared`);
});
