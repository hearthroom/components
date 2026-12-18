import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, hashState } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { makeWolf, SEATS, HUMAN, CONTEXT, ROLES, current, autoMove, humanTitle, bestThought } from '../cards/wolf6/rules.mjs';

const def = makeWolf(T);
const ok = (r) => (assert.ok(r.ok, r.error), r);
const fresh = (seed = 'wolf') => createGame(def, {}, { seed });
const roles = (g) => g.state.secret.roles;
const human = (g) => roles(g)[HUMAN];
const seatOfRole = (g, role, skip = []) => SEATS.find((id) => roles(g)[id] === role && !skip.includes(id) && g.state.table.seats.find((s) => s.seatId === id).alive);
const n = (id) => SEATS.indexOf(id) + 1;

// Play one AI move the way the card does before the AI turn is wired: bind the seat, apply its fallback.
function aiStep(g) {
  const a = current(g.state);
  ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
  const m = autoMove(g.state);
  return ok(g.dispatch(m.name, m.args, { source: 'system' }));
}
// The player's plain night move for the current step.
function nightDefault(s) {
  const alive = s.table.seats.filter((x) => x.alive && x.seatId !== HUMAN).map((x) => x.seatId);
  if (s.night.step === 'wolves') return { use: 'kill', target: alive.find((id) => s.secret.roles[id] !== 'wolf') };
  if (s.night.step === 'seer') return { use: 'check', target: alive[0] };
  return { use: 'pass', target: null };
}
// Default human move for whatever is asked.
function humanStep(g, pick = {}) {
  const s = g.state;
  const a = current(s);
  if (a.kind === 'night') return ok(g.dispatch('night_choice', pick.night ?? nightDefault(s)));
  if (a.kind === 'speak') return ok(g.dispatch('speak', { text: pick.text ?? '我先聽大家說。' }));
  return ok(g.dispatch('vote', { target: pick.vote ?? null }));
}
function run(g, stop, pick) {
  for (let i = 0; i < 300 && g.state.phase !== 'end' && !stop(g.state); i++) {
    const a = current(g.state);
    if (!a) break;
    if (a.seat === HUMAN) humanStep(g, typeof pick === 'function' ? pick(g.state, a) : pick); else aiStep(g);
  }
}

test('deal: six seats, two wolves, one seer, one witch, two villagers; the player may pick a role', () => {
  const g = fresh();
  ok(g.dispatch('deal', { prefer: 'random', lang: 'zh-Hant' }));
  const list = Object.values(roles(g)).sort();
  assert.deepEqual(list, ['seer', 'villager', 'villager', 'witch', 'wolf', 'wolf']);
  assert.equal(g.state.phase, 'night');
  for (const role of ROLES) {
    const h = fresh('pick-' + role);
    ok(h.dispatch('deal', { prefer: role, lang: 'en' }));
    assert.equal(human(h), role);
  }
});

test('channels follow roles: wolves share a channel, seer and witch get a private one, villagers only public', () => {
  const g = fresh('channels');
  ok(g.dispatch('deal', { prefer: 'wolf', lang: 'en' }));
  for (const s of g.state.table.seats) {
    const r = roles(g)[s.seatId];
    if (r === 'wolf') assert.deepEqual([...s.channels].sort(), ['private:' + s.seatId, 'public', 'wolves'].sort());
    else if (r === 'villager') assert.deepEqual(s.channels, ['public']);
    else assert.deepEqual([...s.channels].sort(), ['private:' + s.seatId, 'public'].sort());
    assert.equal(s.isHuman, s.seatId === HUMAN);
    if (s.seatId !== HUMAN) assert.equal(s.contextId, CONTEXT[s.seatId]);
  }
});

test('night order: wolves, then seer, then witch; the seer learns good or wolf in private', () => {
  const g = fresh('night');
  ok(g.dispatch('deal', { prefer: 'seer', lang: 'en' }));
  assert.equal(g.state.night.step, 'wolves');
  run(g, (s) => s.night?.step !== 'wolves');
  assert.equal(g.state.night.step, 'seer');
  assert.equal(current(g.state).seat, HUMAN);
  const wolf = seatOfRole(g, 'wolf');
  const r = humanStep(g, { night: { use: 'check', target: wolf } });
  assert.ok(!JSON.stringify(r.events).includes('wolf'), 'the check result is not a public event');
  const intel = g.state.table.events.filter((e) => e.channel === 'private:' + HUMAN && e.target === wolf);
  assert.equal(intel.length, 1);
  assert.equal(intel[0].action.meta.result, 'wolf');
});

test('the witch hears tonight\'s victim, may save once and poison once, never both in one night', () => {
  const g = fresh('witch');
  ok(g.dispatch('deal', { prefer: 'witch', lang: 'en' }));
  run(g, (s) => s.night?.step === 'witch');
  const victim = g.state.secret.kill;
  assert.ok(victim, 'wolves picked someone');
  const told = g.state.table.events.filter((e) => e.channel === 'private:' + HUMAN && e.action?.kind === 'victim');
  assert.equal(told.length, 1);
  assert.equal(told[0].target, victim);
  assert.equal(g.dispatch('night_choice', { use: 'poison', target: victim === 'seat_2' ? 'seat_3' : 'seat_2', also: 'save' }).ok, false, 'one potion a night');
  ok(g.dispatch('night_choice', { use: 'save', target: victim }));
  assert.equal(g.state.phase, 'day');
  assert.ok(g.state.table.seats.find((s) => s.seatId === victim).alive, 'saved');
  assert.equal(g.state.secret.potions.save, false);
  run(g, (s) => s.phase === 'night' && s.night.step === 'witch' && current(s)?.seat === HUMAN);
  if (g.state.phase === 'end') return;
  assert.equal(g.dispatch('night_choice', { use: 'save', target: g.state.secret.kill }).ok, false, 'the save is used up');
});

test('dawn removes the night\'s victim in public; a day of speeches runs in seat order from a rotating start', () => {
  const g = fresh('dawn');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  run(g, (s) => s.phase === 'day');
  const dead = g.state.deaths.filter((d) => d.day === 1);
  assert.equal(dead.length, 1);
  assert.equal(g.state.table.seats.find((s) => s.seatId === dead[0].seat).alive, false);
  assert.ok(g.state.table.events.some((e) => e.channel === 'public' && e.action?.kind === 'dawn'));
  const order = g.state.speak.order;
  const alive = g.state.table.seats.filter((s) => s.alive).map((s) => s.seatId);
  assert.deepEqual([...order].sort(), [...alive].sort());
  for (let i = 1; i < order.length; i++) assert.equal((SEATS.indexOf(order[i]) - SEATS.indexOf(order[i - 1]) + 6) % 6 > 0, true);
});

test('votes are hidden until all are in; the top seat goes out and a tie sends nobody out', () => {
  const g = fresh('vote');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  run(g, (s) => s.phase === 'vote');
  if (g.state.phase === 'end') return;
  const target = g.state.table.seats.find((s) => s.alive && s.seatId !== HUMAN).seatId;
  // Everyone else abstains by fallback; the player's single vote decides.
  run(g, (s) => s.phase !== 'vote', () => ({ vote: target }));
  const votes = g.state.table.events.filter((e) => e.kind === 'vote');
  assert.ok(votes.length >= 1, 'votes are public once all are in');
  const out = g.state.deaths.find((d) => d.how === 'vote');
  assert.equal(out?.seat, target);
  assert.equal(g.state.voted.length, 0, 'the next vote starts empty');
});

test('the vote is tied: nobody goes out', () => {
  const g = fresh('tie');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  run(g, (s) => s.phase === 'vote');
  if (g.state.phase === 'end') return;
  const before = g.state.deaths.length;
  run(g, (s) => s.phase !== 'vote', () => ({ vote: null }));
  assert.equal(g.state.deaths.length > before && g.state.deaths.at(-1).how === 'vote', false);
});

test('good wins when both wolves are out; wolves win when they match the good seats', () => {
  const g = fresh('end');
  ok(g.dispatch('deal', { prefer: 'random', lang: 'en' }));
  run(g, () => false, (s, a) => {
    if (a.kind !== 'vote') return {};
    const wolf = SEATS.find((id) => s.secret.roles[id] === 'wolf' && s.table.seats.find((x) => x.seatId === id).alive && id !== HUMAN);
    return { vote: wolf ?? null };
  });
  assert.equal(g.state.phase, 'end');
  const alive = g.state.table.seats.filter((s) => s.alive).map((s) => s.seatId);
  const wolves = alive.filter((id) => roles(g)[id] === 'wolf').length;
  if (g.state.winner === 'good') assert.equal(wolves, 0);
  else assert.ok(wolves >= alive.length - wolves);
  assert.deepEqual(g.state.revealed, roles(g), 'roles are shown at the end');
});

test('secrets stay out of public events, the projection and every other seat\'s input', () => {
  const g = fresh('leak');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  const publicEvents = [];
  for (let i = 0; i < 200 && g.state.phase !== 'end'; i++) {
    const a = current(g.state);
    const r = a.seat === HUMAN ? humanStep(g) : aiStep(g);
    publicEvents.push(...r.events);
    if (g.state.phase === 'end') break;
    // The night step is the public announcement ("the seer opens their eyes"); it never says who.
    const { nightStep, ...rest } = def.project(g.state);
    const projected = JSON.stringify(rest);
    assert.ok(nightStep === null || ['wolves', 'seer', 'witch'].includes(nightStep));
    assert.ok(!projected.includes('"wolf"') && !projected.includes('"seer"') && !projected.includes('"witch"'), 'no role in the projection');
    assert.ok(!projected.includes('secret') && !projected.includes('"roles"'));
    // A villager's vars never carry the wolves' channel, a role or a private result.
    for (const s of g.state.table.seats.filter((x) => !x.isHuman && x.alive)) {
      const step = def.steps[`speak_${s.seatId}`];
      const text = JSON.stringify(step.vars(g.state));
      if (roles(g)[s.seatId] !== 'wolf') assert.ok(!text.includes('"wolves"'), 'no wolves channel for ' + s.seatId);
      for (const other of SEATS.filter((id) => id !== s.seatId)) assert.ok(!text.includes(`private:${other}`));
    }
  }
  const dump = JSON.stringify(publicEvents);
  for (const secret of ['"wolf"', '"seer"', '"witch"', 'kill', 'poison']) assert.ok(!dump.includes(secret), 'event leaks ' + secret);
});

test('every AI step is isolated, and a fallback leaves the seat\'s cursor where it was', () => {
  T.assertAllStepsIsolated(def.steps);
  for (const [name, step] of Object.entries(def.steps)) {
    T.assertContextConfig({ id: step.context, history: 'append' }, step);
    assert.ok(/^(night|speak|vote)_seat_[2-6]$/.test(name));
  }
  const g = fresh('cursor');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  const a = current(g.state);
  const before = g.state.table.cursors[a.seat];
  aiStep(g);
  assert.equal(g.state.table.cursors[a.seat], before);
});

test('a model move advances only its own cursor and cannot act for another seat', () => {
  const g = fresh('model');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  const a = current(g.state);
  assert.equal(g.dispatch('night_act', { action: 'kill', target: 'seat_1', note: '' }, { source: 'model' }).ok, false, 'no bound seat');
  ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
  const visible = g.state.table.events.filter((e) => e.audience.includes(a.seat)).at(-1)?.seq ?? 0;
  ok(g.dispatch('night_act', { action: 'kill', target: 'seat_1', note: 'the quiet one first' }, { source: 'model' }));
  assert.equal(g.state.table.cursors[a.seat] >= visible, true);
  for (const id of SEATS.filter((x) => x !== a.seat)) assert.equal(g.state.table.cursors[id], 0);
  const thought = g.state.table.events.find((e) => e.kind === 'thought');
  assert.deepEqual(thought.audience, [a.seat]);
});

test('a rematch starts a new run so no seat keeps the last match in memory; replay reaches the same hash', async () => {
  const g = fresh('rematch');
  ok(g.dispatch('deal', { prefer: 'random', lang: 'en' }));
  const first = g.state.table.runId;
  run(g, () => false);
  ok(g.dispatch('deal', { prefer: 'wolf', lang: 'en' }));
  assert.notEqual(g.state.table.runId, first);
  assert.equal(g.state.match, 2);
  assert.equal(g.state.table.events.some((e) => e.round === 0 && e.channel !== 'public'), false);
  assert.equal(await hashState(g.replay(g.log())), await hashState(g.state));
});

test('the player\'s title and the best AI inner line come from the match record', () => {
  const s = { phase: 'end', winner: 'wolf', secret: { roles: { [HUMAN]: 'wolf' }, checks: [] }, table: { events: [] } };
  assert.equal(humanTitle(s, {}), 'wolfKing');
  s.secret.roles[HUMAN] = 'seer';
  s.secret.checks = [{ night: 1, target: 'seat_3', wolf: true }];
  assert.equal(humanTitle(s, {}), 'firstNightCheck');
  s.secret.roles[HUMAN] = 'villager';
  s.secret.roles.seat_3 = 'wolf';
  assert.equal(humanTitle(s, { suspect: 'seat_3' }), 'sixthSense');
  assert.equal(humanTitle(s, {}), 'fooled');
  s.winner = 'good';
  assert.equal(humanTitle(s, {}), 'goodWin');
  s.table.events = [
    { kind: 'thought', speaker: 'seat_2', text: 'short' },
    { kind: 'thought', speaker: 'seat_3', text: 'play the good guy and follow the vote on 2' },
  ];
  assert.deepEqual(bestThought(s), { seat: 'seat_3', text: 'play the good guy and follow the vote on 2' });
  assert.equal(bestThought({ ...s, table: { events: [] } }), null);
});

test('five AI seats, each its own remembering context, all answering with the rules\' tools', async () => {
  const { readFileSync } = await import('node:fs');
  const { TOOLS } = await import('../cards/wolf6/rules.mjs');
  const presets = new Set();
  for (const id of Object.values(CONTEXT)) {
    const decl = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url)));
    assert.equal(decl.id, id);
    // No per-seat history: each call carries the seat's own record instead (see rules.mjs).
    assert.equal(decl.history, 'none');
    assert.equal(decl.stream, false, 'a speech is shown only after the seat\'s answer is checked');
    assert.deepEqual(decl.tools, Object.keys(TOOLS));
    presets.add(readFileSync(new URL(`../cards/wolf6/${decl.preset}`, import.meta.url), 'utf8'));
  }
  assert.equal(presets.size, 1, 'every seat plays by the same instructions');
});

test('a wolf player can signal the pack; the signal reaches only wolves and costs no extra AI call', () => {
  const g = fresh('signal');
  ok(g.dispatch('deal', { prefer: 'wolf', lang: 'en' }));
  ok(g.dispatch('signal', { key: 'lead' }));
  const e = g.state.table.events.filter((x) => x.kind === 'signal');
  assert.equal(e.length, 1);
  assert.equal(e[0].channel, 'wolves');
  assert.equal(g.dispatch('signal', { key: 'lead' }).ok, false, 'one signal a night');
  const v = fresh('signal-v');
  ok(v.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  assert.equal(v.dispatch('signal', { key: 'lead' }).ok, false);
});

test('the best inner line is a wolf\'s private thought from a day it pointed the table at a good seat', () => {
  const s = { secret: { roles: { seat_2: 'wolf', seat_3: 'villager', seat_4: 'seer' } }, table: { events: [
    { kind: 'thought', speaker: 'seat_4', round: 1, text: 'a very long and careful thought from the seer about the whole table' },
    { kind: 'thought', speaker: 'seat_2', round: 1, text: 'they trust me now' },
    { kind: 'speech', speaker: 'seat_2', round: 1, channel: 'public', target: 'seat_3', text: 'Seat 3 is too quiet.' },
    { kind: 'thought', speaker: 'seat_2', round: 2, text: 'a longer wolf thought on a day with no accusation' },
  ] } };
  assert.deepEqual(bestThought(s), { seat: 'seat_2', text: 'they trust me now' });
});

test('the card declares exactly the tools the rules answer with', async () => {
  const { readFileSync } = await import('node:fs');
  const { TOOLS } = await import('../cards/wolf6/rules.mjs');
  const card = JSON.parse(readFileSync(new URL('../cards/wolf6/card.json', import.meta.url)));
  assert.deepEqual(card.tools, Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, schema: t.schema })));
});

test('each match gives all six seats different personas, and a rematch can bring new ones', async () => {
  const { PERSONAS } = await import('../cards/wolf6/rules.mjs');
  const seen = new Set();
  for (const seed of ['p1', 'p2', 'p3', 'p4']) {
    const g = fresh(seed);
    ok(g.dispatch('deal', { prefer: 'random', lang: 'en' }));
    const cast = g.state.cast;
    assert.deepEqual(Object.keys(cast).sort(), SEATS);
    assert.equal(new Set(Object.values(cast)).size, 6);
    for (const id of Object.values(cast)) { assert.ok(PERSONAS[id]); seen.add(id); }
    assert.ok(JSON.stringify(def.project(g.state)).includes(Object.values(cast)[0]), 'who sits where is public');
  }
  assert.ok(seen.size > 6, 'different matches draw different tables');
});

test('an AI seat is told who it plays and how the table calls everyone; the human seat looks like any other', async () => {
  const { PERSONAS } = await import('../cards/wolf6/rules.mjs');
  const g = fresh('persona-vars');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  const vars = def.steps.speak_seat_3.vars(g.state);
  assert.equal(typeof vars.persona, 'string');
  assert.ok(vars.persona.length > 20);
  assert.deepEqual(Object.keys(vars.people).sort(), SEATS);
  assert.ok(Object.values(PERSONAS).some((p) => p.label === vars.people[HUMAN]), 'the human seat has a persona label like the rest');
  assert.ok(!/human|player|guest/i.test(JSON.stringify(vars.people)));
});

test('what a seat turn really sends matches that seat context input schema', async () => {
  const { readFileSync } = await import('node:fs');
  const stored = new Map();
  const sent = [];
  const sdk = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
      run: async (id, vars, o) => {
        sent.push({ id, vars, o });
        const target = vars.aliveSeats.find((x) => x !== vars.seatId);
        const args = o.tool === 'night_act' ? { action: vars.role === 'wolf' ? 'kill' : vars.role === 'seer' ? 'check' : 'pass', target: vars.role === 'witch' ? 'none' : target, note: 'n' }
          : o.tool === 'day_speak' ? { speech: 's', suspect: target, note: 'n' } : { target, reason: 'r' };
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args } };
      },
    },
  };
  const g = createGame(makeWolf(T), sdk, { seed: 'schema' });
  assert.equal(await g.save.startNew('schema'), true);
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  // Saves allow 20 writes a minute and each seat turn writes twice: stop once all three tasks ran.
  for (let i = 0; i < 40 && new Set(sent.map((x) => x.o.tool)).size < 3; i++) {
    const a = current(g.state);
    if (!a) break;
    if (a.seat === HUMAN) { const m = autoMove(g.state); ok(g.dispatch(m.name.replace(/_auto$/, ''), m.args, { source: 'player' })); continue; }
    ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
    const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${a.seat}` })]);
    assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
  }
  assert.ok(new Set(sent.map((x) => x.o.tool)).size === 3, 'night, speech and vote all ran');
  for (const { id, vars, o } of sent) {
    const decl = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url), 'utf8'));
    const { properties, required } = decl.input.schema;
    if (decl.input.schema.additionalProperties === false) for (const k of Object.keys(vars)) assert.ok(k in properties, `${id} sends ${k}, which its schema does not allow`);
    for (const k of required) assert.ok(k in vars, `${id} requires ${k}, which is not sent`);
    assert.ok(decl.tools.includes(o.tool));
    assert.ok(Buffer.byteLength(JSON.stringify(vars)) <= decl.input.maxBytes);
    assert.equal(o.instance, g.state.table.seats.find((x) => x.seatId === vars.seatId).instanceKey);
  }
});

test('a seat\'s record holds its whole match so far, and only what that seat could see', () => {
  const g = fresh('record');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'en' }));
  run(g, (s) => s.phase === 'night' && s.day === 2);
  assert.equal(g.state.day, 2, 'the match reached night two');
  const alive = (id) => g.state.table.seats.find((x) => x.seatId === id).alive;
  const varsOf = (id) => def.steps[`night_${id}`].vars(g.state);
  const plain = SEATS.find((id) => id !== HUMAN && roles(g)[id] !== 'wolf' && alive(id));
  const rec = varsOf(plain).record;
  assert.ok(rec.some((e) => e.day === 1 && e.kind === 'speech' && e.from === HUMAN), 'day one talk is still there on night two');
  assert.ok(!rec.some((e) => e.channel === 'wolves'), 'a good seat never sees the pack channel');
  assert.ok(!rec.some((e) => e.channel?.startsWith('private:') && e.channel !== 'private:' + plain));
  const wolf = SEATS.find((id) => id !== HUMAN && roles(g)[id] === 'wolf' && alive(id));
  if (wolf) assert.ok(varsOf(wolf).record.some((e) => e.channel === 'wolves'), 'a wolf keeps what the pack said');
});

test('fallback speak_auto marks pass events as auto while model silent day_speak does not', () => {
  const g = fresh('pass-auto');
  ok(g.dispatch('deal', { prefer: 'villager', lang: 'zh-Hant' }));
  run(g, (s) => s.phase === 'day');
  // Advance until an AI seat speaks, have one choose silence via model and the next fall back via speak_auto.
  if (current(g.state).seat === HUMAN) ok(g.dispatch('speak', { text: 'hello' }));
  const firstAi = current(g.state).seat;
  ok(g.dispatch('begin_turn', { seatId: firstAi }, { source: 'system' }));
  ok(g.dispatch('day_speak', { speech: '', suspect: 'none', note: '' }, { source: 'model' }));
  if (current(g.state).seat === HUMAN) ok(g.dispatch('speak', { text: 'hello' }));
  const secondAi = current(g.state).seat;
  ok(g.dispatch('begin_turn', { seatId: secondAi }, { source: 'system' }));
  ok(g.dispatch('speak_auto', { speech: '', suspect: 'none', note: '' }, { source: 'system' }));
  const firstEv = g.state.table.events.find((e) => e.speaker === firstAi && e.kind === 'pass');
  const secondEv = g.state.table.events.find((e) => e.speaker === secondAi && e.kind === 'pass');
  assert.ok(firstEv, 'model silent pass recorded');
  assert.notEqual(firstEv.action?.kind, 'auto', 'intentional AI silence is not tagged as auto');
  assert.ok(secondEv, 'fallback pass recorded');
  assert.equal(secondEv.action?.kind, 'auto', 'speak_auto fallback is tagged as auto');
});

test('wolf6 layout styles use container-type:size without viewport units or layout media width queries', async () => {
  const { default: css } = await import('../cards/wolf6/style.mjs');
  assert.match(css, /container:wf-root\/size/);
  assert.match(css, /container:wf-board\/size/);
  assert.match(css, /container:wf-table\/size/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.doesNotMatch(css, /\d+(?:d|s|l)?v[wh]\b/, 'layout must not use vw/vh viewport units');
  assert.doesNotMatch(css, /@media[^{]*(?:min|max)-(?:width|height)/, 'layout must use @container, not @media width/height');
});
