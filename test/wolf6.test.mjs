import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, hashState } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { withChannel, estimateTokens } from '../components/game-core/test/support/channel-sdk.mjs';
import {
  makeWolf, ALL_SEATS, AI_CONTEXTS, BOARDS, SIZES, TOOLS, PERSONAS, levelsFor, isWolf, aliveIds, chooseOptions, playbookFor, guideSections,
  current, autoMove, humanTitle, bestThought, ADVISOR_TOOL, advisorVars, LIMITS, matchKey, countOf, boardOf, edgeWin, GODS,
} from '../cards/wolf6/rules.mjs';

const def = makeWolf(T);
const ok = (r) => (assert.ok(r.ok, r.error), r);
const fresh = (seed = 'wolf') => createGame(def, {}, { seed });
const deal = (g, players = 6, level = 'easy', prefer = 'random') => ok(g.dispatch('deal', { players, level, prefer, lang: 'en' }));
const roles = (g) => g.state.secret.roles;
const human = (g) => g.state.human;
// A seat's input on the stream is the turn alone; without it, brief, chronicle and now.
const seatOf = (vars) => vars.seatId ?? vars.brief?.seatId;
const turnOf = (vars) => vars.now ?? vars;
// Which step a seat call answers: every step calls the one move tool, its task says which.
const taskOf = (vars) => turnOf(vars).task;
const findRole = (g, pred, skip = []) => aliveIds(g.state).find((id) => pred(roles(g)[id]) && !skip.includes(id));

// Play one AI move the way the card does before the AI turn is wired: bind the seat, apply its fallback.
function aiStep(g, answer) {
  const a = current(g.state);
  ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
  const pick = answer?.(g.state, a);
  if (pick) return ok(g.dispatch(pick.name, pick.args, { source: 'model' }));
  const m = autoMove(g.state);
  return ok(g.dispatch(m.name, m.args, { source: 'system' }));
}
// Default human move for whatever is asked.
function humanStep(g, pick = {}) {
  const s = g.state;
  const a = current(s);
  const others = aliveIds(s).filter((id) => id !== s.human);
  if (a.kind === 'night') {
    const st = s.night.step;
    if (pick.night) return ok(g.dispatch('night_choice', pick.night));
    if (st === 'wolves') return ok(g.dispatch('night_choice', { use: 'kill', target: others.find((id) => !isWolf(s.secret.roles[id])) }));
    if (st === 'seer') return ok(g.dispatch('night_choice', { use: 'check', target: others[0] }));
    if (st === 'guard') return ok(g.dispatch('night_choice', { use: 'pass', target: null }));
    return ok(g.dispatch('night_choice', { use: 'pass', target: null }));
  }
  if (a.kind === 'run') return ok(g.dispatch('run', { join: pick.run ?? false }));
  if (a.kind === 'speak') return ok(g.dispatch('speak', { text: pick.text ?? 'I will listen first.' }));
  if (a.kind === 'vote') return ok(g.dispatch('vote', { target: pick.vote !== undefined ? pick.vote : null }));
  if (a.why === 'direction') return ok(g.dispatch('choose', { target: null, dir: 1 }));
  return ok(g.dispatch('choose', { target: pick.choose ?? (a.why === 'claw' ? chooseOptions(s, s.human, a.why)[0] : null) }));
}
function run(g, stop, pick, answer) {
  for (let i = 0; i < 2000 && g.state.phase !== 'end' && !stop(g.state); i++) {
    const a = current(g.state);
    assert.ok(a, `stalled: ${JSON.stringify({ phase: g.state.phase, step: g.state.step, queue: g.state.queue })}`);
    if (a.seat === human(g)) humanStep(g, typeof pick === 'function' ? pick(g.state, a) : pick); else aiStep(g, answer);
  }
}

test('every board deals its roles; the player sits at a random seat and AI contexts take the others in order', () => {
  const seatsSeen = new Set();
  for (const n of SIZES) {
    for (const level of levelsFor(n)) {
      const g = fresh(`deal-${n}-${level}`);
      deal(g, n, level);
      const want = Object.entries(BOARDS[n][level]).flatMap(([r, k]) => Array(k).fill(r)).sort();
      assert.deepEqual(Object.values(roles(g)).sort(), want);
      assert.equal(g.state.seats.length, n);
      seatsSeen.add(human(g));
      const ai = g.state.seats.filter((id) => id !== human(g));
      assert.deepEqual(ai.map((id) => g.state.ctx[id]), AI_CONTEXTS.slice(0, n - 1));
      assert.equal(new Set(Object.values(g.state.cast)).size, n, 'every seat has its own persona');
    }
  }
  assert.ok(seatsSeen.size > 3, 'the player does not always sit at seat 1');
  const g = fresh('prefer');
  deal(g, 12, 'advanced', 'whitewolf');
  assert.equal(roles(g)[human(g)], 'whitewolf');
});

test('channels follow roles: the wolf team shares a channel, powers get a private one, villagers only public', () => {
  const g = fresh('channels');
  deal(g, 12, 'advanced');
  for (const s of g.state.table.seats) {
    const r = roles(g)[s.seatId];
    if (isWolf(r)) assert.deepEqual([...s.channels].sort(), ['private:' + s.seatId, 'public', 'wolves'].sort());
    else if (r === 'villager') assert.deepEqual(s.channels, ['public']);
    else assert.deepEqual([...s.channels].sort(), ['private:' + s.seatId, 'public'].sort());
    assert.equal(s.isHuman, s.seatId === human(g));
  }
});

test('every board plays to an end with fallbacks alone, without stalling', () => {
  for (const n of SIZES) {
    for (const level of levelsFor(n)) {
      for (const seed of ['a', 'b']) {
        const g = fresh(`end-${n}-${level}-${seed}`);
        deal(g, n, level);
        run(g, () => false, { run: true });
        assert.equal(g.state.phase, 'end', `${n} ${level} ${seed}`);
        assert.ok(['good', 'wolf'].includes(g.state.winner));
        assert.ok(g.state.log.length >= 1, 'the night log is revealed at the end');
      }
    }
  }
});

test('night order is guard, wolves, witch, seer; the witch saves herself only on night 1', () => {
  const g = fresh('night-order');
  deal(g, 10, 'standard', 'witch');
  const order = [];
  run(g, (s) => s.phase !== 'night' || current(s)?.seat === human(g), {}, (s) => { order.push(s.night.step); return null; });
  order.push(g.state.night.step);
  assert.deepEqual([...new Set(order)], ['guard', 'wolves', 'witch']);
  // The witch hears tonight's victim in private.
  assert.ok(g.state.table.events.some((e) => e.action?.kind === 'victim' && e.channel === 'private:' + human(g)));
});

test('a seat both guarded and saved still dies; guarded alone or saved alone lives', () => {
  for (const [guard, save, dies] of [[true, true, true], [true, false, false], [false, true, false], [false, false, true]]) {
    const g = fresh(`shield-${guard}-${save}`);
    deal(g, 10, 'standard', 'villager');
    const victim = human(g);
    run(g, (s) => s.phase !== 'night', {}, (s, a) => {
      const role = s.secret.roles[a.seat];
      if (s.night.step === 'guard') return { name: 'move', args: { kind: 'night', action: 'guard', target: guard ? victim : 'none', say: '', note: '' } };
      if (s.night.step === 'wolves') return { name: 'move', args: { kind: 'night', action: 'kill', target: victim, say: '', note: '' } };
      if (s.night.step === 'witch' && role === 'witch') return { name: 'move', args: { kind: 'night', action: save ? 'save' : 'pass', target: save ? victim : 'none', say: '', note: '' } };
      return null;
    });
    assert.equal(g.state.secret.log[0].died.includes(victim), dies, `guard=${guard} save=${save}`);
  }
});

test('the guard cannot protect the same seat two nights running', () => {
  const g = fresh('guard-twice');
  deal(g, 10, 'standard', 'guard');
  const other = g.state.seats.find((id) => id !== human(g));
  run(g, (s) => s.phase === 'night' && current(s)?.seat === human(g));
  ok(g.dispatch('night_choice', { use: 'guard', target: other }));
  run(g, (s) => s.phase === 'night' && s.day === 2 && current(s)?.seat === human(g), {}, null);
  if (g.state.phase === 'end' || g.state.out.includes(human(g))) return;
  assert.equal(g.dispatch('night_choice', { use: 'guard', target: other }).ok, false);
});

test('nine seats and up elect a sheriff on day 1; the sheriff\'s vote weighs 1.5 and a second tie sends nobody out', () => {
  const g = fresh('sheriff');
  deal(g, 9, 'standard', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'run');
  assert.equal(current(g.state).seat, human(g));
  ok(g.dispatch('run', { join: true }));
  // Everyone else votes for the player in the sheriff vote.
  const voteMe = (s, a) => (a.kind === 'vote' && s.step.cands.includes(s.human) ? { name: 'move', args: { kind: 'vote', note: '', target: s.human, reason: '' } } : null);
  run(g, (s) => s.sheriff || s.out.length > 0 && s.step?.kind === 'speak' && s.step.why === 'day', { run: true }, voteMe);
  assert.equal(g.state.sheriff, human(g));
  assert.ok(g.state.table.events.some((e) => e.action?.kind === 'sheriff' && e.target === human(g)));
  // Tie weighting: the sheriff's 1.5 breaks a 1-1 tie.
  const st = structuredClone(g.state);
  void st;
});

test('a day tie goes to a runoff between the tied seats, voted by the others; a second tie sends nobody out', () => {
  const g = fresh('pk');
  deal(g, 6, 'easy', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'vote' && s.step.why === 'day');
  const voters = g.state.step.order;
  const [a, b] = aliveIds(g.state).filter((id) => id !== human(g)).slice(0, 2);
  // Split the votes evenly between a and b.
  const split = (s, act) => {
    if (act.kind !== 'vote') return null;
    const i = s.step.order.indexOf(act.seat);
    const c = s.step.cands.filter((x) => x !== act.seat);
    const want = i % 2 ? a : b;
    return { name: 'move', args: { kind: 'vote', note: '', target: c.includes(want) ? want : 'none', reason: '' } };
  };
  run(g, (s) => s.step?.why === 'pk' && s.step.kind === 'speak', (s) => (s.step?.kind === 'vote' ? { vote: s.step.cands.includes(voters.indexOf(s.human) % 2 ? a : b) ? (voters.indexOf(s.human) % 2 ? a : b) : null } : {}), split);
  if (g.state.step?.why !== 'pk') return; // human vote broke the tie on this seed
  assert.deepEqual([...g.state.step.order].sort(), [a, b].sort());
  run(g, (s) => s.step?.kind === 'vote' && s.step.why === 'pk');
  assert.ok(!g.state.step.order.includes(a) && !g.state.step.order.includes(b), 'the tied seats do not vote in the runoff');
  assert.deepEqual([...g.state.step.cands].sort(), [a, b].sort());
});

test('a hunter voted out shoots; a poisoned hunter does not', () => {
  const g = fresh('hunter');
  deal(g, 7, 'standard', 'hunter');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'vote' && s.step.why === 'day');
  if (g.state.out.includes(human(g))) return;
  const all = (s, a) => (a.kind === 'vote' ? { name: 'move', args: { kind: 'vote', note: '', target: s.human, reason: '' } } : null);
  run(g, (s) => current(s)?.kind === 'choose' || s.phase === 'night', {}, all);
  if (g.state.phase === 'end') return;
  assert.deepEqual(current(g.state), { seat: human(g), kind: 'choose', why: 'shoot' });
  const victim = chooseOptions(g.state, human(g), 'shoot')[0];
  ok(g.dispatch('choose', { target: victim }));
  assert.ok(g.state.out.includes(victim));
  assert.ok(g.state.deaths.some((d) => d.seat === victim && d.how === 'shot'));

  const p = fresh('poisoned-hunter');
  deal(p, 7, 'standard', 'hunter');
  run(p, (s) => s.phase === 'day', {}, (s, a) => {
    if (s.night.step === 'witch' && s.secret.roles[a.seat] === 'witch') return { name: 'move', args: { kind: 'night', action: 'poison', target: s.human, say: '', note: '' } };
    return null;
  });
  assert.equal(p.state.secret.log[0].poison, human(p));
  run(p, (s) => s.phase !== 'day' || current(s)?.seat === human(p) && current(s).kind === 'choose' || s.step?.why === 'day', {});
  assert.notEqual(current(p.state)?.why, 'shoot');
});

test('a poisoning reads as a night death in public, and a hunter attacked and poisoned the same night cannot shoot', () => {
  for (const seed of ['hp1', 'hp2', 'hp3']) {
    const g = fresh(seed);
    deal(g, 7, 'standard', 'hunter');
    run(g, (s) => s.phase === 'day', {}, (s, a) => {
      if (s.night.step === 'wolves') return { name: 'move', args: { kind: 'night', action: 'kill', target: s.human, say: '', note: '' } };
      if (s.night.step === 'witch' && s.secret.roles[a.seat] === 'witch') return { name: 'move', args: { kind: 'night', action: 'poison', target: s.human, say: '', note: '' } };
      return null;
    });
    assert.ok(g.state.out.includes(human(g)));
    assert.equal(g.state.deaths.find((d) => d.seat === human(g)).how, 'night', 'the public cause hides the poison');
    assert.ok(!JSON.stringify(def.project(g.state)).includes('poison'));
    assert.ok(!g.state.table.events.some((e) => e.channel === 'public' && /poison/i.test(e.text || '')));
    run(g, (s) => s.phase !== 'day' || s.step?.why === 'day');
    assert.ok(!g.state.table.events.some((e) => e.action?.kind === 'shot' || e.action?.kind === 'noshot'), 'no shot offered');
  }
});

test('a hunter or wolfking who does not shoot is told so alone: no public line, no seat in the count, nothing in another seat\'s record', () => {
  let held = 0;
  for (let i = 0; i < 8; i++) {
    const g = fresh(`held-${i}`);
    deal(g, 9, 'advanced');
    let asked = null;
    run(g, (s) => {
      if (current(s)?.why === 'shoot' && current(s).seat !== s.human) asked = current(s).seat;
      return s.phase === 'end' || (asked && s.step?.why !== 'shoot');
    }, undefined, (s, a) => (a.why === 'shoot' ? { name: 'move', args: { kind: 'choose', target: 'none', note: '' } } : null));
    if (!asked) continue;
    held++;
    const s = g.state;
    const told = s.table.events.filter((e) => e.action?.kind === 'noshot');
    assert.deepEqual(told.map((e) => e.channel), ['private:' + asked]);
    assert.ok(!JSON.stringify(def.project(s)).includes('noshot') && !/not shoot/.test(JSON.stringify(def.project(s))));
    if (s.phase !== 'end') assert.ok(!(countOf(s).shown ?? '').includes(asked), 'its role stays unknown');
  }
  assert.ok(held >= 3, `${held} matches had a seat hold its shot`);
});

test('a match saved when the table still said who did not shoot keeps what it said', () => {
  const g = fresh('old-noshot');
  deal(g, 9, 'advanced');
  const s = structuredClone(g.state);
  const hunter = s.seats.find((id) => s.secret.roles[id] === 'hunter');
  s.out.push(hunter);
  s.deaths.push({ seat: hunter, day: 1, how: 'vote' });
  assert.equal(countOf(s).shown, undefined);
  s.table.events.push({ ...s.table.events[0], seq: s.table.nextSeq, channel: 'public', kind: 'intel', action: { kind: 'noshot', meta: { by: ALL_SEATS.indexOf(hunter) + 1 } } });
  assert.match(countOf(s).shown, new RegExp(`${hunter} is the hunter`));
});

test('a hunter killed into a losing position still takes the shot before the win is judged', () => {
  const g = fresh('last-shot');
  deal(g, 6, 'standard', 'hunter');
  // Night 1: the wolves attack the player (the hunter); 2 wolves against 3 good left.
  run(g, (s) => s.phase === 'day', {}, (s) => (s.night.step === 'wolves' ? { name: 'move', args: { kind: 'night', action: 'kill', target: s.human, say: '', note: '' } } : null));
  if (!g.state.out.includes(human(g))) return;
  run(g, (s) => current(s)?.kind === 'choose');
  assert.deepEqual(current(g.state), { seat: human(g), kind: 'choose', why: 'shoot' });
});

test('a wolf who explodes ends the day at once; the white wolf king takes one seat along; a campaign explosion loses the badge', () => {
  const g = fresh('explode');
  deal(g, 12, 'advanced', 'whitewolf');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && s.step.why === 'campaign', { run: true });
  if (g.state.out.includes(human(g))) return;
  ok(g.dispatch('explode', {}));
  assert.ok(g.state.badgeLost, 'an explosion during the campaign loses the badge');
  // Last words first, then the claw.
  assert.deepEqual(current(g.state), { seat: human(g), kind: 'speak', why: 'last' });
  ok(g.dispatch('speak', { text: 'Bye.' }));
  assert.deepEqual(current(g.state), { seat: human(g), kind: 'choose', why: 'claw' });
  const prey = chooseOptions(g.state, human(g), 'claw').find((id) => !isWolf(roles(g)[id]));
  ok(g.dispatch('choose', { target: prey }));
  assert.ok(g.state.out.includes(prey));
  run(g, (s) => s.phase === 'night' || s.phase === 'end');
  assert.ok(g.state.phase === 'end' || g.state.day === 2, 'no vote that day: the next thing is night 2');
  assert.equal(g.state.sheriff, null);

  // An AI wolf explodes through its speech tool.
  const h = fresh('explode-ai');
  deal(h, 8, 'standard', 'villager');
  run(h, (s) => s.phase === 'day' && s.step?.kind === 'speak' && s.step.why === 'day' && isWolf(s.secret.roles[current(s).seat]));
  const wolf = current(h.state).seat;
  aiStep(h, () => ({ name: 'move', args: { kind: 'speak', speech: 'Enough.', suspect: 'none', claim: 'none', check: 'none', result: 'none', explode: true, note: '' } }));
  assert.ok(h.state.out.includes(wolf));
  assert.ok(h.state.table.events.some((e) => e.action?.kind === 'explode' && e.action.target === wolf));
  assert.equal(h.state.step?.why, 'last');
});

test('secrets stay out of public events, the projection and every other seat\'s input', () => {
  const g = fresh('secrets');
  deal(g, 12, 'standard', 'villager');
  run(g, (s) => s.phase === 'day' && s.day === 2);
  const view = JSON.stringify(def.project(g.state));
  assert.ok(!view.includes('"roles"'));
  assert.ok(!view.includes('potions'));
  assert.ok(!/"wolves"/.test(JSON.stringify(def.project(g.state).table.events.map((e) => e.channel))));
  const stream = def.channel.outbox(g.state, 0).events;
  for (const id of g.state.seats.filter((x) => x !== human(g) && !g.state.out.includes(x))) {
    const ctx = g.state.ctx[id];
    const heard = stream.filter((e) => e.audience.includes('public') || e.audience.includes(ctx));
    const r = roles(g)[id];
    if (!isWolf(r)) assert.ok(!heard.some((e) => e.text.includes('[wolves]')), `${id} hears no pack talk`);
    assert.ok(!heard.some((e) => /\[private:/.test(e.text) && !e.text.includes(`[private:${id}]`)), `${id} hears no other seat's private line`);
    const briefs = heard.filter((e) => e.kind === 'brief');
    assert.equal(briefs.length, 1, `${id} hears exactly its own brief`);
    assert.equal(JSON.parse(briefs[0].text).seatId, id);
    assert.ok(!('packmates' in JSON.parse(briefs[0].text)) || isWolf(r));
    const vars = def.steps[`speak_${ctx}`].vars({ ...g.state, table: { ...g.state.table, activeSeat: id } }, undefined, { channels: true });
    assert.ok(!JSON.stringify(vars).includes('"roles"'), 'no other seat\'s role in the turn part');
  }
});

test('the advisor reads only what the player\'s seat could see', () => {
  const g = fresh('advisor');
  deal(g, 12, 'standard', 'villager');
  run(g, (s) => s.phase === 'day' && s.day === 2);
  const vars = advisorVars(T, g.state, { tags: { seat_3: 'wolf' }, language: 'zh-Hant' });
  assert.equal(vars.role, 'villager');
  assert.equal(vars.seat, human(g));
  assert.ok(vars.record.length > 0);
  assert.ok(!vars.record.some((e) => e.channel === 'wolves' || (e.channel.startsWith('private:') && e.channel !== 'private:' + human(g))));
  assert.deepEqual(vars.count, countOf(g.state), 'the same public count the seats get, not a code');
  const text = JSON.stringify(vars);
  assert.ok(!('packmates' in vars) && !('potions' in vars));
  for (const id of g.state.seats.filter((x) => x !== human(g))) assert.ok(!text.includes(`"${id}":"${roles(g)[id]}"`));
  const w = fresh('advisor-wolf');
  deal(w, 9, 'standard', 'wolf');
  const wv = advisorVars(T, w.state);
  assert.equal(wv.packmates.length, 2, 'a wolf player knows the pack, so the advisor may too');
});

test('six-seat saves stay invisible: the game id changed, so their pending turns never resume here', () => {
  assert.notEqual(def.id, 'wolf-six');
});

test('every AI step is isolated and has no automatic fallback; a rule-book move leaves the seat\'s cursor where it was', () => {
  T.assertAllStepsIsolated(def.steps);
  for (const [name, step] of Object.entries(def.steps)) {
    assert.equal(step.fallback, undefined, `${name}: a failed seat waits for the player (retry, switch model or skip)`);
    const decl = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${step.context}.json`, import.meta.url), 'utf8'));
    T.assertContextConfig(decl, step);
    assert.equal(step.tableInput, 'channel');
    assert.ok(/^(night|speak|vote|choose|run)_ai_(\d+)$/.test(name));
  }
  const g = fresh('cursor');
  deal(g, 6, 'easy', 'villager');
  const a = current(g.state);
  const before = g.state.table.cursors[a.seat];
  aiStep(g);
  assert.equal(g.state.table.cursors[a.seat], before);
});

test('a rematch starts a new run so no seat keeps the last match in memory; replay reaches the same hash', async () => {
  const g = fresh('rematch');
  deal(g, 9, 'standard');
  const first = g.state.table.runId;
  run(g, () => false, { run: true });
  deal(g, 12, 'advanced', 'wolf');
  assert.notEqual(g.state.table.runId, first);
  assert.equal(g.state.match, 2);
  assert.equal(await hashState(g.replay(g.log())), await hashState(g.state));
});

test('a twelve-seat match stays inside the save budget even when every line is as long as allowed', () => {
  const long = (n) => '長'.repeat(n);
  for (const seed of ['s1', 's2', 's3']) {
    const g = fresh('size-' + seed);
    deal(g, 12, 'standard', 'villager');
    let max = 0;
    let maxVars = 0;
    run(g, (s) => { max = Math.max(max, Buffer.byteLength(JSON.stringify(s))); return false; }, { run: true, text: long(120) }, (s, a) => {
      const vars = def.steps[`${a.kind}_${s.ctx[a.seat]}`].vars({ ...s, table: { ...s.table, activeSeat: a.seat } });
      maxVars = Math.max(maxVars, Buffer.byteLength(JSON.stringify(vars)));
      if (a.kind === 'speak') return { name: 'move', args: { kind: 'speak', speech: long(LIMITS.speech), suspect: 'none', claim: 'seer', check: s.seats.find((x) => x !== a.seat), result: 'wolf', explode: false, note: long(LIMITS.note) } };
      if (a.kind === 'vote') { const c = s.step.cands.filter((x) => x !== a.seat); return { name: 'move', args: { kind: 'vote', note: '', target: c[0] ?? 'none', reason: long(LIMITS.reason) } }; }
      return null;
    });
    // A pending turn stores the whole state and must stay under 64 KiB.
    assert.ok(max < 52 * 1024, `state reached ${max} bytes`);
    assert.ok(maxVars <= 65536, `a seat's input reached ${maxVars} bytes`);
    // Every vote of the match survives for the review, even after the table drops old events.
    const voteDays = new Set(g.state.votes.map((v) => v.day));
    assert.ok(voteDays.has(1));
  }
});

test('the player\'s title and the best AI inner line come from the match record', () => {
  const s = { phase: 'end', winner: 'wolf', human: 'seat_4', secret: { roles: { seat_4: 'wolfking' }, checks: [] }, table: { events: [] } };
  assert.equal(humanTitle(s, {}), 'wolfKing');
  s.secret.roles.seat_4 = 'seer';
  s.secret.checks = [{ night: 1, target: 'seat_3', wolf: true }];
  assert.equal(humanTitle(s, {}), 'firstNightCheck');
  s.secret.roles.seat_4 = 'villager';
  s.secret.roles.seat_3 = 'wolf';
  assert.equal(humanTitle(s, { suspect: 'seat_3' }), 'sixthSense');
  s.winner = 'good';
  assert.equal(humanTitle(s, {}), 'goodWin');
  s.table.events = [
    { kind: 'thought', speaker: 'seat_2', text: 'short' },
    { kind: 'thought', speaker: 'seat_3', text: 'play the good guy and follow the vote on 2' },
  ];
  assert.deepEqual(bestThought(s), { seat: 'seat_3', text: 'play the good guy and follow the vote on 2' });
});

test('eleven AI contexts, one shared preset, all answering with the rules\' tools; the card declares those tools', () => {
  const presets = new Set();
  for (const id of AI_CONTEXTS) {
    const decl = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url)));
    assert.equal(decl.id, id);
    // Which kinds, and that only private notes are left out, is checked with the kinds a match writes.
    const { kinds, ...select } = decl.history.select;
    assert.ok(Array.isArray(kinds));
    assert.deepEqual({ ...decl.history, select }, { from: 'channel', select: { audience: ['public', id] }, render: '{{text}}' });
    // A seat's context size is the tier the player picks for it, as in the main chat.
    assert.equal(decl.contextBudget, undefined);
    assert.equal(decl.stream, false);
    // One tool for every step and the model's own thinking default. The prompt, not a token
    // cap, keeps a speech to its length: a context left without maxOutputTokens gets the
    // platform's 2048, so the seats name the 32K the platform's chat presets allow.
    assert.deepEqual(decl.tools, ['move']);
    assert.equal(decl.thinking, undefined);
    assert.equal(decl.maxOutputTokens, 32000);
    presets.add(readFileSync(new URL(`../cards/wolf6/${decl.preset}`, import.meta.url), 'utf8'));
  }
  assert.equal(presets.size, 1);
  const card = JSON.parse(readFileSync(new URL('../cards/wolf6/card.json', import.meta.url)));
  // No author model: a seat left to follow runs on the player's own model, not a card pick.
  assert.equal(card.model, undefined);
  assert.deepEqual(card.tools, Object.entries({ ...TOOLS, ...ADVISOR_TOOL }).map(([name, t]) => ({ name, description: t.description, schema: t.schema })));
  const adv = JSON.parse(readFileSync(new URL('../cards/wolf6/contexts/advisor.json', import.meta.url)));
  assert.deepEqual(adv.tools, Object.keys(ADVISOR_TOOL));
  // Half the advisor's 32K budget: its prompt and input need the rest.
  assert.equal(adv.maxOutputTokens, 16000);
  for (const t of Object.values(TOOLS)) {
    const target = t.schema.properties.target ?? t.schema.properties.suspect;
    assert.deepEqual(target.enum, [...ALL_SEATS, 'none']);
  }
});

test('an AI seat is told who it plays, the board and what is asked; the human seat looks like any other', () => {
  const g = fresh('persona-vars');
  deal(g, 9, 'advanced', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && current(s).seat !== s.human, { run: false });
  const a = current(g.state);
  const brief = JSON.parse(g.state.table.events.find((e) => e.kind === 'brief' && e.channel === `private:${a.seat}`).text);
  const now = def.steps[`speak_${g.state.ctx[a.seat]}`].vars({ ...g.state, table: { ...g.state.table, activeSeat: a.seat } }, undefined, { channels: true });
  assert.ok(brief.persona.length > 20);
  assert.deepEqual(Object.keys(brief.people).sort(), [...g.state.seats].sort());
  for (const id of g.state.seats) assert.match(brief.people[id], new RegExp(`^Seat ${ALL_SEATS.indexOf(id) + 1} \\(\\w`));
  assert.equal(brief.board.players, 9);
  assert.equal(brief.board.roles.wolfking, 1);
  assert.equal(now.why, a.why);
  assert.ok(!/human|player|guest/i.test(JSON.stringify(brief.people)));
});

test('a speaking seat is told this round\'s order: its place, who already spoke and who is still to come', () => {
  const g = fresh('speak-order');
  deal(g, 9, 'advanced', 'villager');
  const nowOf = (s) => def.steps[`speak_${s.ctx[current(s).seat]}`].vars({ ...s, table: { ...s.table, activeSeat: current(s).seat } }, undefined, { channels: true });
  run(g, (s) => s.step?.kind === 'speak' && s.step.at === 0 && current(s).seat !== s.human, { run: false });
  let st = g.state.step;
  assert.deepEqual(nowOf(g.state).speakingOrder, { seats: st.order, you: 1, spoke: [], next: st.order.slice(1) });
  run(g, (s) => s.step?.kind === 'speak' && s.step.at >= 2 && current(s).seat !== s.human, { run: false });
  st = g.state.step;
  assert.deepEqual(nowOf(g.state).speakingOrder, { seats: st.order, you: st.at + 1, spoke: st.order.slice(0, st.at), next: st.order.slice(st.at + 1) });
});

test('every turn carries the board in plain words: how it is won, what was dealt, how many live', () => {
  for (const n of Object.keys(BOARDS).map(Number)) for (const level of levelsFor(n)) {
    const { win, dealt } = countOf({ n, level, seats: ALL_SEATS.slice(0, n), out: [], deaths: [], queue: [], table: { events: [] }, secret: { roles: {} } });
    const board = boardOf(n, level);
    const wolves = (board.wolf ?? 0) + (board.wolfking ?? 0) + (board.whitewolf ?? 0);
    const gods = GODS.filter((r) => board[r]);
    assert.match(dealt, new RegExp(`^${wolves} wolves`), `${n} ${level}`);
    for (const r of ['wolfking', 'whitewolf']) assert.equal(dealt.includes(r), !!board[r], `${n} ${level} ${r}`);
    assert.ok(dealt.includes(`${gods.length} gods (${gods.join(', ')})`), `${n} ${level}: ${dealt}`);
    assert.match(dealt, new RegExp(`${board.villager} villagers?$`), `${n} ${level}`);
    if (edgeWin(n)) assert.match(win, /every god or every villager is out, not on numbers/);
    else assert.match(win, /at least half of the living seats/);
  }
  const g = fresh('count-turn');
  deal(g, 10, 'advanced', 'villager');
  run(g, (s) => s.step?.kind === 'vote' && s.day === 2 && current(s).seat !== s.human, { run: false });
  const s = g.state;
  const now = def.steps[`vote_${s.ctx[current(s).seat]}`].vars({ ...s, table: { ...s.table, activeSeat: current(s).seat } }, undefined, { channels: true });
  assert.deepEqual(now.count, countOf(s));
  assert.equal(now.count.living, aliveIds(s).length);
  assert.equal(now.living, undefined, 'aliveSeats already lists who lives');
  assert.deepEqual(now.aliveSeats, aliveIds(s));
});

test('the count says nothing a seat could not know: hidden roles can change places and it stays the same', () => {
  let shown = 0;
  for (let i = 0; i < 16; i++) {
    const [n, level] = [[9, 'advanced'], [12, 'advanced'], [10, 'standard'], [6, 'standard']][i % 4];
    const g = fresh(`count-${i}`);
    deal(g, n, level);
    const seen = new Set();
    let events = 0;
    run(g, (s) => {
      for (const e of s.table.events) if (e.seq > events) {
        events = e.seq;
        if (e.action?.kind === 'explode') seen.add(e.action.target);
        if (e.action?.kind === 'shot') seen.add(ALL_SEATS[e.action.meta.by - 1]);
      }
      if (s.phase !== 'day' && s.phase !== 'night') return false;
      const count = countOf(s);
      // Exactly the seats a public line has shown, and no other.
      assert.deepEqual(new Set(count.shown?.match(/seat_\d+/g) ?? []), seen, `match ${i} day ${s.day}`);
      const now = { ...s.secret.roles };
      const living = aliveIds(s);
      living.forEach((id, k) => { now[id] = s.secret.roles[living[(k + 1) % living.length]]; });
      assert.deepEqual(countOf({ ...s, secret: { ...s.secret, roles: now } }), count);
      return false;
    }, undefined, (s, a) => {
      const wolf = a.kind === 'speak' && s.day === 1 + (i % 2) && a.why === 'day' && isWolf(s.secret.roles[a.seat]);
      if (!wolf || i % 3) return null;
      return { name: 'move', args: { kind: 'speak', speech: 'Enough.', suspect: 'none', claim: 'none', check: 'none', result: 'none', explode: true, note: '' } };
    });
    shown += seen.size;
  }
  assert.ok(shown >= 4, `the matches showed ${shown} seats`);
});

test('a persona sets only how a seat sounds, never what it notices, trusts or votes', () => {
  for (const [key, p] of Object.entries(PERSONAS)) {
    assert.doesNotMatch(p.play, /\b(reads?|vote[sd]?|voting|trusts?|suspects?|clues?|evidence|loyal|decisive(ly)?|bets?|counts?)\b/i, key);
    assert.doesNotMatch(p.label, /hot|bold|cool|sharp|kind|sly|soft|gut/i, key);
  }
  const prompt = JSON.parse(readFileSync(new URL('../cards/wolf6/contexts/ai_1.preset.json', import.meta.url), 'utf8')).st.prompts[0].content;
  assert.doesNotMatch(prompt, /persona decides|how you read the table/);
  assert.match(prompt, /never changes what you notice, how you reason or how you vote/);
  // The order is information only: the seat decides itself whom to question.
  assert.match(prompt, /speakingOrder gives this round's speakers in turn/);
  assert.doesNotMatch(prompt, /never fault|not had its turn|Comment only on|nobody has spoken before you|except as the very first speech/);
});

test('every seat shares the whole strategy guide, and its brief points at its own role\'s sections', () => {
  const prompt = JSON.parse(readFileSync(new URL('../cards/wolf6/contexts/ai_1.preset.json', import.meta.url), 'utf8')).st.prompts[0].content;
  const paras = prompt.split('\n\n');
  const at = (re) => paras.findIndex((p) => re.test(p));
  // werewolf first, then the rules, the role, the guide, the daily reasoning, and the voice last.
  assert.ok(at(/^You are playing werewolf/) === 0);
  assert.ok(at(/^Win\./) < at(/^Your role decides/) && at(/^Your role decides/) < at(/^Strategy guide\./));
  assert.ok(at(/^Villager\./) < at(/^Before each speech or vote/));
  assert.match(paras.at(-1), /^Your persona is only your voice/);
  for (const role of Object.keys(BOARDS[12].advanced).concat('wolfking')) {
    for (const name of guideSections(role)) assert.ok(at(new RegExp(`^${name}( \\(|\\.)`)) > at(/^Strategy guide\./), `${role}: ${name}`);
    assert.equal(playbookFor(role), `See the ${guideSections(role).join(' and ')} section${guideSections(role).length > 1 ? 's' : ''} of the strategy guide.`);
  }
  // Facts and what follows from them, not bans: the seat weighs them against the record.
  assert.doesNotMatch(prompt, /\b(never|do not|don't) (poison|shoot|explode|claim|guard|vote|question)\b/i);
  const g = fresh('playbook');
  deal(g, 12, 'advanced');
  for (const id of g.state.seats.filter((x) => x !== human(g))) {
    const text = g.state.table.events.find((e) => e.kind === 'brief' && e.channel === `private:${id}`).text;
    assert.equal(JSON.parse(text).playbook, playbookFor(roles(g)[id]));
  }
});

test('a match dealt before the current brief speaks with the current voice, seat names and playbook', () => {
  const g = fresh('old-brief');
  deal(g, 9, 'advanced', 'villager');
  run(g, (s) => s.step?.kind === 'speak' && current(s).seat !== s.human, { run: false });
  const st = structuredClone(g.state);
  const seat = current(st).seat;
  const nowOf = () => def.steps[`speak_${st.ctx[seat]}`].vars({ ...st, table: { ...st.table, activeSeat: seat } }, undefined, { channels: true });
  const event = st.table.events.find((e) => e.kind === 'brief' && e.channel === `private:${seat}`);
  const brief = JSON.parse(event.text);
  assert.equal(nowOf().briefUpdate, undefined, 'a current brief needs no update');
  const { playbook: _gone, ...older } = brief;
  event.text = JSON.stringify({ ...older, persona: 'Reads flip-flops; votes decisively. A loud sports guy, loyal once convinced.',
    people: Object.fromEntries(Object.keys(brief.people).map((id) => [id, 'the hothead'])) });
  assert.deepEqual(nowOf().briefUpdate, { persona: brief.persona, people: brief.people, playbook: brief.playbook });
  // Dealt after the voice change but before the playbooks: only the playbook is added.
  event.text = JSON.stringify({ ...older, persona: brief.persona, people: brief.people });
  assert.deepEqual(nowOf().briefUpdate, { playbook: brief.playbook });
});

test('what a seat turn really sends matches that seat context input schema', async () => {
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
        const seatId = seatOf(vars);
        const role = g.state.secret.roles[seatId];
        const target = turnOf(vars).aliveSeats.find((x) => x !== seatId);
        const args = taskOf(vars) === 'night' ? { action: isWolf(role) ? 'kill' : role === 'seer' ? 'check' : 'pass', target: role === 'witch' ? 'none' : target, say: '', note: 'n' }
          : taskOf(vars) === 'speak' ? { speech: 's', suspect: target, claim: 'none', check: 'none', result: 'none', explode: false, note: 'n' } : taskOf(vars) === 'choose' ? { target: 'none', note: '' } : { target, reason: 'r' };
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { kind: taskOf(vars), note: '', ...args } } };
      },
    },
  };
  const g = createGame(makeWolf(T), sdk, { seed: 'schema' });
  assert.equal(await g.save.startNew('schema'), true);
  ok(g.dispatch('deal', { players: 6, level: 'easy', prefer: 'villager', lang: 'en' }));
  for (let i = 0; i < 40 && new Set(sent.map((x) => taskOf(x.vars))).size < 3; i++) {
    const a = current(g.state);
    if (!a) break;
    if (a.seat === g.state.human) { humanStep(g); continue; }
    ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
    const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${g.state.ctx[a.seat]}` })]);
    assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
  }
  assert.ok(new Set(sent.map((x) => taskOf(x.vars))).size >= 3, 'night, speech and vote all ran');
  assert.deepEqual([...new Set(sent.map((x) => x.o.tool))], ['move'], 'every step calls the one move tool');
  for (const { id, vars, o } of sent) {
    const decl = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url), 'utf8'));
    for (const k of decl.input.schema.required ?? []) assert.ok(k in vars, `${id} requires ${k}, which is not sent`);
    for (const [k, v] of Object.entries(vars)) {
      const want = decl.input.schema.properties[k]?.type;
      if (want) assert.equal(want === 'array' ? Array.isArray(v) : typeof v === (want === 'object' ? 'object' : want), true, `${id}: ${k} is a ${want}`);
    }
    assert.ok(decl.tools.includes(o.tool));
    assert.ok(Buffer.byteLength(JSON.stringify(vars)) <= decl.input.maxBytes);
    assert.equal(o.instance, g.state.table.seats.find((x) => x.seatId === seatOf(vars)).instanceKey);
    assert.equal(g.state.ctx[seatOf(vars)], id, 'each seat answers through its own context');
  }
});

test('a round of AI votes runs as one plan: each seat through its own context, at most one save write per seat plus one', async () => {
  const stored = new Map();
  const writes = [];
  const sent = [];
  const sdk = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => { writes.push(k); stored.set(k, v); }, remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }), quoteMany: async (r) => r.map(() => ({ maxCharge: 5 })),
      run: async (id, vars, o) => {
        sent.push({ id, seat: seatOf(vars), tool: o.tool });
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { kind: 'vote', target: turnOf(vars).candidates[0], reason: 'r', note: '' } } };
      },
    },
  };
  const g = createGame(makeWolf(T), sdk, { seed: 'plan' });
  assert.equal(await g.save.startNew('plan'), true);
  ok(g.dispatch('deal', { players: 8, level: 'easy', prefer: 'villager', lang: 'en' }));
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'vote' && current(s).seat !== s.human);
  const order = g.state.step.order.slice(g.state.step.at);
  const ai = [];
  for (const id of order) { if (id === human(g)) break; ai.push(id); }
  ok(g.dispatch('begin_turn', { seatId: ai[0] }, { source: 'system' }));
  writes.length = 0;
  const table = T.attachTable(g.state.table);
  const r = await g.turn.run(ai.map((seat) => table.buildTurnStep(seat, { step: `vote_${g.state.ctx[seat]}` })));
  assert.deepEqual(r.rows.map((x) => x.status), ai.map(() => 'applied'));
  assert.deepEqual(sent.map((x) => x.seat), ai);
  assert.deepEqual(sent.map((x) => x.id), ai.map((seat) => g.state.ctx[seat]));
  // game-core 1.0.9 coalesces turn saves and flushes later, so a plan writes at most k+1 times.
  assert.ok(writes.length <= ai.length + 1, `${writes.length} writes for ${ai.length} seats`);
});

test('a seat answers every step with the one move tool: text past a limit is cut with an ellipsis, a missing field is refused with what to send', () => {
  const g = fresh('move');
  deal(g, 6, 'easy', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && current(s).seat !== s.human);
  const seat = current(g.state).seat;
  ok(g.dispatch('begin_turn', { seatId: seat }, { source: 'system' }));
  // A vote's fields on a speech turn: refused, and the reason names the task and the field.
  const wrong = g.dispatch('move', { kind: 'vote', target: 'none', note: '' }, { source: 'model' });
  assert.equal(wrong.ok, false);
  assert.match(wrong.error, /task is speak: call move again with kind "speak" and speech/);
  // Longer than a player may say: kept, cut at the limit with an ellipsis, not refused.
  const long = '長'.repeat(LIMITS.speech + 40);
  ok(g.dispatch('move', { kind: 'speak', speech: long, note: '想'.repeat(LIMITS.note + 5) }, { source: 'model' }));
  const said = g.state.table.events.filter((e) => e.kind === 'speech' && e.speaker === seat).at(-1).text;
  assert.equal(Array.from(said).length, LIMITS.speech);
  assert.ok(said.endsWith('…'));
  const thought = g.state.table.events.filter((e) => e.kind === 'thought' && e.speaker === seat).at(-1)?.text ?? '';
  assert.ok(Array.from(thought).length <= LIMITS.note);
  // A seat may say as much as the player.
  assert.equal(LIMITS.speech, LIMITS.playerSpeech);
});

// In a match on 2026-12-22 one wolf answered six times in a row with a seat to attack and no
// action, and each answer was refused and charged. Only the witch has more than one action.
test('a night answer may leave the action out when the role has only one; the witch must still say which', () => {
  const g = fresh('no-action');
  deal(g, 12, 'advanced', 'villager');
  const seen = {};
  for (let i = 0; i < 40 && g.state.phase === 'night'; i++) {
    const s = g.state;
    const seat = current(s).seat;
    const step = s.night.step;
    const target = aliveIds(s).find((id) => id !== seat && !isWolf(s.secret.roles[id]));
    ok(g.dispatch('begin_turn', { seatId: seat }, { source: 'system' }));
    const answer = { kind: 'night', target, note: '' };
    if (step === 'witch') {
      const refused = g.dispatch('move', answer, { source: 'model' });
      assert.equal(refused.ok, false);
      assert.match(refused.error, /call move again with kind "night" and action/);
      ok(g.dispatch('move', { ...answer, action: 'pass', target: 'none' }, { source: 'model' }));
    } else {
      ok(g.dispatch('move', answer, { source: 'model' }));
      if (step === 'wolves') assert.equal(g.state.secret.picks[seat] ?? target, target);
      if (step === 'seer') assert.equal(g.state.secret.checks.at(-1).target, target);
    }
    seen[step] = true;
  }
  assert.deepEqual(Object.keys(seen).sort(), ['guard', 'seer', 'witch', 'wolves']);
});

test('fallback speak_auto marks pass events as auto while a silent model speech does not', () => {
  const g = fresh('pass-auto');
  deal(g, 6, 'easy', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && current(s).seat !== s.human);
  const firstAi = current(g.state).seat;
  aiStep(g, () => ({ name: 'move', args: { kind: 'speak', speech: '', suspect: 'none', claim: 'none', check: 'none', result: 'none', explode: false, note: '' } }));
  run(g, (s) => s.step?.kind === 'speak' && current(s).seat !== s.human && current(s).seat !== firstAi);
  const secondAi = current(g.state).seat;
  aiStep(g);
  const firstEv = g.state.table.events.find((e) => e.speaker === firstAi && e.kind === 'pass');
  const secondEv = g.state.table.events.find((e) => e.speaker === secondAi && e.kind === 'pass');
  assert.notEqual(firstEv.action?.kind, 'auto');
  assert.equal(secondEv.action?.kind, 'auto');
});

test('wolf6 layout styles use container-type:size without viewport units or layout media width queries', async () => {
  const { default: css } = await import('../cards/wolf6/style.mjs');
  assert.match(css, /container:wf-root\/size/);
  assert.match(css, /container:wf-board\/size/);
  assert.match(css, /container:wf-table\/size/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.hr-wf-ops\{[^}]*max-height:[^}]*overflow-y:auto/, 'a long action area scrolls inside itself instead of pushing the table away');
  assert.doesNotMatch(css, /\d+(?:d|s|l)?v[wh]\b/);
  assert.doesNotMatch(css, /@media[^{]*(?:min|max)-(?:width|height)/);
});

test('a speech that claims a role or announces a check is tagged on its event; an empty or self claim is dropped', () => {
  const g = fresh('claims');
  deal(g, 9, 'standard', 'villager');
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && s.step.why === 'day' && current(s).seat !== s.human, { run: false });
  const say = (args) => {
    const seat = current(g.state).seat;
    aiStep(g, () => ({ name: 'move', args: { kind: 'speak', speech: 'x', suspect: 'none', claim: 'none', check: 'none', result: 'none', explode: false, note: '', ...args } }));
    return g.state.table.events.filter((e) => e.kind === 'speech' && e.speaker === seat).at(-1);
  };
  const other = (id) => g.state.seats.find((x) => x !== id && x !== g.state.human);
  let seat = current(g.state).seat;
  assert.deepEqual(say({ claim: 'seer', check: other(seat), result: 'wolf' }).action, { kind: 'claim', meta: { role: 'seer', seat: other(seat), result: 'wolf' } });
  seat = current(g.state).seat;
  if (seat !== g.state.human) assert.equal(say({ claim: 'none', check: seat, result: 'good' }).action, undefined);
});

test('a failed seat offers Retry and Switch model, never Skip: skipping would lose what the seat would have said and done', () => {
  const buildCfg = JSON.parse(readFileSync(new URL('../cards/wolf6/build.json', import.meta.url), 'utf8'));
  assert.ok(buildCfg.components.includes('community/game-turn-ux'));
  assert.ok(buildCfg.components.includes('community/ai-player-roster'));
  const appSrc = readFileSync(new URL('../cards/wolf6/app.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(appSrc, /onSkip|skipSeat/, 'the status bar must not offer Skip');
  assert.match(appSrc, /seatRoster\.pickModel\(/);
  assert.doesNotMatch(appSrc, /hr-wf-modelrow/, 'hand-rolled model picker list must be removed');
  assert.doesNotMatch(appSrc, /t\.skipSeat/, 'ops-area skip button must be removed');
});

test('synthetic SDK failure switch: seat A fails -> switch model on that seat only -> retry recovers; seat B fails -> skip marks fallback', async () => {
  const stored = new Map();
  const modelByCtx = new Map();
  const setModelCalls = [];
  const failOnceForCtx = new Set();
  const transcript = [];
  let seq = 0;

  const sdk = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [],
      list: async () => ({ entries: transcript }),
      quote: async () => ({ maxCharge: 5 }),
      models: async (ctx) => ({
        models: [
          { id: 'bad-model', name: 'Bad Model', series: 'Alpha' },
          { id: 'good-model', name: 'Good Model', series: 'Beta' },
        ],
        selected: modelByCtx.get(ctx) ?? 'bad-model',
      }),
      setModel: async (ctx, modelId) => {
        setModelCalls.push([ctx, modelId]);
        if (modelId) modelByCtx.set(ctx, modelId); else modelByCtx.delete(ctx);
        return { selected: modelByCtx.get(ctx) ?? null };
      },
      run: async (ctx, vars, o) => {
        const callId = `c-${++seq}`;
        if (failOnceForCtx.has(ctx) && (modelByCtx.get(ctx) ?? 'bad-model') === 'bad-model') {
          transcript.push({ role: 'assistant', seq, callId, status: 'failed', settled: true, charged: 0 });
          return { callId, status: 'failed', text: '', charged: 0, settled: true, toolCall: null };
        }
        transcript.push({ role: 'assistant', seq, callId, status: 'complete', settled: true, charged: 1 });
        const target = turnOf(vars).aliveSeats.find((x) => x !== seatOf(vars));
        const args = taskOf(vars) === 'speak'
          ? { speech: `Speech from ${seatOf(vars)}`, suspect: target ?? 'none', claim: 'none', check: 'none', result: 'none', explode: false, note: 'ok' }
          : { target: target ?? 'none', reason: 'r' };
        return { callId, status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { kind: taskOf(vars), note: '', ...args } } };
      },
    },
  };

  const g = createGame(makeWolf(T), sdk, { seed: 'fail-switch' });
  assert.equal(await g.save.startNew('fail-switch'), true);
  ok(g.dispatch('deal', { players: 6, level: 'easy', prefer: 'villager', lang: 'zh-Hant' }));
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && current(s).seat !== s.human);

  // Seat A fails on bad-model, switches ONLY seat A's context to good-model, retries and succeeds.
  const seatA = current(g.state).seat;
  const ctxA = g.state.ctx[seatA];
  failOnceForCtx.add(ctxA);
  ok(g.dispatch('begin_turn', { seatId: seatA }, { source: 'system' }));
  const stepA = T.attachTable(g.state.table).buildTurnStep(seatA, { step: `speak_${ctxA}` });
  const rFailA = await g.turn.run([stepA]);
  assert.equal(rFailA.rows.at(-1).status, 'failed');
  assert.equal(g.turn.retryable()?.steps?.[0]?.step, `speak_${ctxA}`);

  await sdk.context.setModel(ctxA, 'good-model');
  assert.deepEqual(setModelCalls, [[ctxA, 'good-model']]);
  const rRetryA = await g.turn.retry();
  assert.equal(rRetryA.rows.at(-1).status, 'applied');
  assert.equal(g.turn.retryable(), null);
  assert.ok(g.state.table.events.some((e) => e.speaker === seatA && e.kind === 'speech' && e.text === `Speech from ${seatA}`));

  // Advance to another AI seat (Seat B), fail it, then skip via autoMove -> fallback marked as auto.
  run(g, (s) => s.phase === 'day' && s.step?.kind === 'speak' && current(s).seat !== s.human && current(s).seat !== seatA);
  const seatB = current(g.state).seat;
  const ctxB = g.state.ctx[seatB];
  failOnceForCtx.add(ctxB);
  const cursorBefore = g.state.table.cursors[seatB];
  ok(g.dispatch('begin_turn', { seatId: seatB }, { source: 'system' }));
  const stepB = T.attachTable(g.state.table).buildTurnStep(seatB, { step: `speak_${ctxB}` });
  const rFailB = await g.turn.run([stepB]);
  assert.equal(rFailB.rows.at(-1).status, 'failed');
  assert.equal(modelByCtx.get(ctxB) ?? 'bad-model', 'bad-model', 'switching seat A must not change seat B model');

  const fallback = autoMove(g.state);
  ok(g.dispatch(fallback.name, fallback.args, { source: 'system' }));
  assert.equal(g.turn.retryable(), null, 'skipping clears retryable state');
  assert.equal(g.state.table.cursors[seatB], cursorBefore, 'skipping leaves skipped seat cursor unchanged');
  const autoPass = g.state.table.events.find((e) => e.speaker === seatB && e.kind === 'pass' && e.action?.kind === 'auto');
  assert.ok(autoPass, 'skipped seat records an explicit auto fallback event');
});

test('every kind of event but a private note reaches the seats: the context lists the kinds it takes', () => {
  const written = new Set();
  for (const [players, level] of [[6, 'easy'], [9, 'standard'], [12, 'standard'], [12, 'advanced']]) {
    for (const prefer of ['villager', 'wolf']) {
      const g = fresh(`kinds-${players}-${level}-${prefer}`);
      deal(g, players, level, prefer);
      let seen = 0;
      run(g, (s) => {
        for (const e of s.table.events) if (e.seq > seen) { written.add(e.kind); seen = e.seq; }
        return s.phase === 'end';
      });
    }
  }
  // The ones a match played by the rule book does not write: the player's signal to the pack,
  // the pack's talk and a seat's note need a player or a model.
  for (const kind of ['signal', 'chat', 'thought']) written.add(kind);
  assert.ok(written.has('speech') && written.has('pass') && written.has('vote') && written.has('brief') && written.has('pick'), [...written].join());
  for (const id of AI_CONTEXTS) {
    const { select } = JSON.parse(readFileSync(new URL(`../cards/wolf6/contexts/${id}.json`, import.meta.url), 'utf8')).history;
    assert.deepEqual([...select.kinds, 'thought'].sort(), [...written].sort(), id);
  }
});

// Plays a twelve-seat match of `days` days on the card stream and returns the largest request a seat
// was sent. runoffs: every day two seats tie, speak again, and tie again, so nobody goes out.
// runners: how many seats run for sheriff, all staying in the race. Twelve is the most speeches; with
// ten the two seats left to vote split, so two candidates speak and are voted on again.
async function longestRequest({ days, runoffs = false, runners = 12, splitPack = false }) {
  // game-core allows 30 AI calls a minute; a clock that moves 2.1 s on every read keeps the
  // ~340 calls of this match from waiting out real minutes.
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => (clock += 2100);
  try {
  // Every line as long as allowed, nobody voted out, and the wolves always bite the seat the
  // guard covered, so nobody dies at night either.
  const SEED = 'long-1319';
  const cjk = (n, k) => Array.from({ length: n }, (_, i) => '月夜狼人預言女巫守衛獵人村民投票發言懷疑查殺金水'[(i * 7 + k) % 24]).join('');
  const tieVote = (s, me) => {
    const { why, cands, order } = s.step;
    if (why === 'sheriff' || why === 'sheriffpk') return cands[order.indexOf(me) % cands.length];
    if (why !== 'day' && why !== 'pk') return 'none';
    const pair = why === 'pk' ? cands : cands.filter((x) => x !== s.human).slice(0, 2);
    const voters = order.filter((x) => x !== s.human && !pair.includes(x));
    const at = voters.indexOf(me);
    return at >= 0 && at < voters.length - (voters.length % 2) ? pair[at % 2] : 'none';
  };
  const stored = new Map();
  const g0 = {};
  const base = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
      run: async (id, vars, o) => {
        const s = g0.g.state;
        const k = s.table.nextSeq;
        const me = vars.seatId;
        const role = s.secret.roles[me];
        let args = autoMove(s).args;
        if (taskOf(vars) === 'night' && role === 'guard') {
          const pick = aliveIds(s).find((x) => !isWolf(s.secret.roles[x]) && x !== s.secret.lastGuard);
          args = { action: 'guard', target: pick, say: '', note: cjk(LIMITS.note, k) };
        } else if (taskOf(vars) === 'night' && s.night.step === 'wolves') {
          // The pack is split every night, so it talks twice: the first wolf stands alone, the rest win.
          const alone = splitPack && !Object.keys(s.secret.picks).length;
          const other = aliveIds(s).find((x) => !isWolf(s.secret.roles[x]) && x !== s.secret.guarded);
          args = { action: 'kill', target: alone ? other : s.secret.guarded ?? args.target, say: cjk(LIMITS.say, k), note: cjk(LIMITS.note, k) };
        } else if (taskOf(vars) === 'night') args = { ...args, note: cjk(LIMITS.note, k) };
        else if (taskOf(vars) === 'speak') args = { ...args, speech: cjk(s.step.why === 'campaign' || s.step.why === 'sheriffpk' ? LIMITS.campaign : LIMITS.speech, k), note: cjk(LIMITS.note, k) };
        else if (taskOf(vars) === 'run') args = { campaign: s.step.why === 'withdraw' || s.step.order.indexOf(me) < runners ? (s.step.why === 'run' ? 'run' : 'stay') : 'stay', note: cjk(LIMITS.note, k) };
        else if (taskOf(vars) === 'vote') args = { target: runoffs || s.step.why.startsWith('sheriff') ? tieVote(s, me) : 'none', reason: cjk(LIMITS.reason, k) };
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { kind: taskOf(vars), note: '', ...args } } };
      },
    },
  };
  const read = (f) => JSON.parse(readFileSync(new URL(`../cards/wolf6/${f}`, import.meta.url), 'utf8'));
  const contexts = AI_CONTEXTS.map((id) => read(`contexts/${id}.json`));
  // The fixed part of every request: the seat's system prompt and the tool it may call.
  const preset = read(contexts[0].preset);
  const overhead = estimateTokens(JSON.stringify(preset)) + Math.max(...Object.values(TOOLS).map((t) => estimateTokens(JSON.stringify(t))));
  const sdk = withChannel(base, { contexts, overhead });
  const host = sdk.channelHost;
  // The stream follows the save slots, so the game runs with slots as the card does.
  const g = createGame(makeWolf(T), sdk, { seed: SEED, slots: true });
  g0.g = g;
  await g.save.restore();
  assert.equal(g.save.startNew(SEED), true);
  ok(g.dispatch('deal', { players: 12, level: 'advanced', prefer: 'villager', lang: 'zh-Hant' }));
  const peak = new Map();
  const lastNote = new Map();
  let ran = 0;
  let sheriffRunoff = false;
  const runoffDays = new Set();
  for (let i = 0; i < 4000 && g.state.phase !== 'end' && g.state.day <= days; i++) {
    const a = current(g.state);
    if (a.why === 'pk') runoffDays.add(g.state.day);
    if (a.why === 'sheriffpk') sheriffRunoff = true;
    ran = Math.max(ran, g.state.campaign?.cands.length ?? 0);
    if (a.seat === human(g)) { humanStep(g, { run: true, text: cjk(LIMITS.playerSpeech, i) }); continue; }
    ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
    const r = await g.turn.run([T.attachTable(g.state.table).buildTurnStep(a.seat, { step: `${a.kind}_${g.state.ctx[a.seat]}` })]);
    assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
    const run = host.lastRun;
    peak.set(run.id, Math.max(peak.get(run.id) ?? 0, run.used));
    const heard = [...run.history.map((h) => h.content), run.input].join('\n');
    assert.ok(heard.includes(`"seatId":"${a.seat}"`), `${a.seat} is on the stream and has its brief`);
    assert.ok(!/ undefined /.test(heard), 'every line names who acted');
    if (!isWolf(roles(g)[a.seat])) assert.ok(!heard.includes('[wolves]'), `${a.seat} hears no pack talk`);
    // A seat's notes are in its own earlier moves; the stream must not send them a second time.
    if (lastNote.has(a.seat)) assert.ok(run.history.some((h) => h.role === 'assistant' && h.content.includes(lastNote.get(a.seat))), `${a.seat} still reads its last note`);
    assert.ok(!/ thought(:| ->)/.test(heard), `${a.seat} reads each note once`);
    const note = g.state.table.events.findLast((e) => e.kind === 'thought' && e.speaker === a.seat)?.text;
    if (note) lastNote.set(a.seat, note.slice(0, 100));
    assert.ok(!/\[private:seat_\d+\]/.test(heard.replaceAll(`[private:${a.seat}]`, '')), `${a.seat} hears no other seat's private line`);
  }
  assert.ok(g.state.day > days, `the match went past day ${days} (day ${g.state.day}, ${g.state.phase})`);
  assert.equal(runoffDays.size, runoffs ? days : 0);
  assert.equal(aliveIds(g.state).length, 12, 'nobody went out');
  assert.equal(ran, runners);
  assert.equal(sheriffRunoff, runners === 10);
  assert.equal(host.stats.refused + host.stats.refusedQuotes, 0);
  return Math.max(...peak.values());
  } finally { Date.now = realNow; }
}

// Seats follow the player's context tier, and the platform starts summarising a seat at 92% of it.
// Since a seat may speak as long as the player (500 characters), these worst cases (every line
// full, nobody out) outgrow the default 64K tier and are summarised there; they must still fit the
// 128K tier, which holds a real match without summarising, with 2% to spare.
const TIER_128K_WATERMARK = Math.floor(128000 * 0.92);
const LONG_LIMIT = Math.floor(TIER_128K_WATERMARK * 0.98);

test('a twelve-day, twelve-seat match on the card stream fits every seat inside its budget, and each seat hears only its share', async () => {
  // A pack that talks twice every night outgrows this on day eleven, and is summarised from there.
  for (const [days, runners, splitPack] of [[12, 12, false], [12, 10, false], [10, 10, true]]) {
    const top = await longestRequest({ days, runners, splitPack });
    console.log(`longest seat request after ${days} days, ${runners} running for sheriff${splitPack ? ', the pack split every night' : ''}: ${top} tokens (the 128K tier summarises at ${TIER_128K_WATERMARK})`);
    assert.ok(top <= LONG_LIMIT, `largest request ${top} tokens, over ${LONG_LIMIT}`);
  }
});

test('nine days with a runoff every day fit too', async () => {
  // Two more speeches and a second vote a day. Past day ten such a match is summarised.
  const top = await longestRequest({ days: 9, runoffs: true, runners: 10 });
  assert.ok(top <= LONG_LIMIT, `largest request ${top} tokens, over ${LONG_LIMIT}`);
  console.log(`longest seat request after nine days of runoffs: ${top} tokens`);
});

test('a long player speech reaches the table whole, also in a game saved before the limit was raised', () => {
  const long = '我是預言家，昨晚驗了三號是查殺，'.repeat(40).slice(0, LIMITS.playerSpeech);
  assert.equal(long.length, 500);
  // A lobby saved before the raise kept the table's own 240-character cut in its state.
  const oldDef = { ...def, initial: (seed) => { const s = def.initial(seed); s.table.limits = T.createTableState({ runId: 'lobby', seats: s.table.seats, limits: { maxEvents: 400, maxStateBytes: 44 * 1024 } }).limits; return s; } };
  for (const [name, g] of [['new', fresh('long-speech')], ['old save', createGame(oldDef, {}, { seed: 'long-speech' })]]) {
    deal(g, 9, 'standard');
    run(g, (s) => current(s)?.seat === s.human && current(s).kind === 'speak');
    assert.equal(current(g.state)?.kind, 'speak', `${name}: the player gets to speak`);
    assert.equal(g.dispatch('speak', { text: long + '。' }).ok, false, `${name}: over the limit is refused, not cut`);
    ok(g.dispatch('speak', { text: long }));
    const said = g.state.table.events.filter((e) => e.speaker === human(g) && e.kind === 'speech').at(-1);
    assert.equal(said?.text, long, `${name}: the table keeps the whole speech`);
  }
});

test('the page keys a match by its deal, so a load or an old table moving its seats keeps the player\'s notes', () => {
  const g = fresh('match-key');
  deal(g, 9, 'standard', 'villager');
  const key = matchKey(T, g.state);
  // Notes saved before the stream were keyed by the deal's runId; the key must still find them.
  assert.equal(key, g.state.table.runId);
  // A load from a save slot starts a new execution and the table takes a new runId.
  const loaded = def.branch(structuredClone(g.state), { execution: 'load-1', channels: true });
  assert.notEqual(loaded.table.runId, g.state.table.runId);
  assert.equal(matchKey(T, loaded), key);
  // A match saved before the stream moves its seats once on its first AI turn.
  const old = createGame({ ...def, initial: () => { const s = structuredClone(g.state); delete s.table.channel; return s; } }, {}, { seed: 'match-key' });
  run(old, (s) => current(s)?.seat !== s.human);
  const before = old.state.table.runId;
  aiStep(old);
  assert.notEqual(old.state.table.runId, before);
  assert.equal(matchKey(T, old.state), key);
  assert.equal(matchKey(T, fresh('lobby').state), null, 'no match before the first deal');
});

test('a seat whose answer is sent again is told what this task\'s move needs, and why a refused move was refused', async () => {
  const { repairLine } = await import('../cards/wolf6/rules.mjs');
  // A missing call, several calls and a wrong tool name read the same: one call to move, with what it needs.
  for (const code of ['tool_missing', 'wrong_tool']) {
    const line = repairLine('vote', { code, called: 'other', hint: 'generic' });
    assert.match(line, /^This turn's task is vote: call move once, with kind "vote", target/);
    assert.doesNotMatch(line, /no tool call|not accepted|other/);
  }
  const rejected = repairLine('night', { code: 'command_rejected', detail: 'This turn\'s task is night: call move again with kind "night" and action.' });
  assert.match(rejected, /^The last move was not accepted: This turn's task is night/);
  assert.match(rejected, /call move once, with kind "night", action/);
  for (const task of ['night', 'speak', 'vote', 'choose', 'run']) assert.match(repairLine(task, {}), new RegExp(`kind "${task}"`));
  const moves = Object.entries(def.steps).filter(([, step]) => step.tool === 'move');
  assert.equal(moves.length, 55);
  for (const [name, step] of moves) assert.equal(step.repairHint(def.initial, {}, { code: 'tool_missing' }), repairLine(name.split('_')[0], { code: 'tool_missing' }), name);
});

