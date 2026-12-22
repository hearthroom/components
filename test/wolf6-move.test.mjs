// What a seat's answer may leave out or fill in for nothing, and what is sent back. A refused answer
// is still paid for, so only one the rules cannot use is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { makeWolf, TOOLS, aliveIds, autoMove, chooseOptions, current, isWolf, repairLine } from '../cards/wolf6/rules.mjs';

const def = makeWolf(T);
const ok = (r) => (assert.ok(r.ok, r.error), r);
const { properties, required } = TOOLS.move.schema;
const bind = (g) => ok(g.dispatch('begin_turn', { seatId: current(g.state).seat }, { source: 'system' }));
const answer = (g, args) => g.dispatch('move', { note: '', ...args }, { source: 'model' });
const now = (g) => { const { seat, kind } = current(g.state); return def.steps[`${kind}_${g.state.ctx[seat]}`].vars(g.state, undefined, { channels: true }); };
const at = (g) => { const v = now(g); return v.now ?? v; };

// Plays the rule-book moves until `stop`, then binds the AI seat that is up.
function upTo(stop, seed, prefer = 'villager', level = 'standard') {
  for (let i = 0; i < 40; i++) {
    const g = createGame(def, {}, { seed: `${seed}-${i}` });
    ok(g.dispatch('deal', { players: 12, level, prefer, lang: 'en' }));
    for (let n = 0; n < 400 && g.state.phase !== 'end'; n++) {
      const s = g.state; const a = current(s);
      if (a.seat !== s.human && stop(s, a)) { bind(g); return g; }
      if (a.seat === s.human) {
        const prey = aliveIds(s).find((id) => id !== a.seat && !isWolf(s.secret.roles[id]));
        ok(a.kind === 'night' ? g.dispatch('night_choice', s.night.step === 'wolves' ? { use: 'kill', target: prey } : s.night.step === 'seer' ? { use: 'check', target: prey } : { use: 'pass', target: null })
          : a.kind === 'run' ? g.dispatch('run', { join: false }) : a.kind === 'speak' ? g.dispatch('speak', { text: 'Listening.' })
            : a.kind === 'vote' ? g.dispatch('vote', { target: null }) : g.dispatch('choose', a.why === 'direction' ? { target: null, dir: 1 } : { target: null }));
        continue;
      }
      bind(g);
      const m = autoMove(s);
      // The table votes a hunter or the seat after it out now and then, so every step comes up.
      ok(answer(g, { kind: a.kind, ...m.args, ...(a.kind === 'vote' ? { target: s.step.cands.find((id) => id !== a.seat) ?? 'none' } : {}) }));
    }
  }
  throw new Error('the step never came up');
}
const STEPS = {
  speak: [(s, a) => a.kind === 'speak', { speech: 'I doubt seat 3.' }],
  vote: [(s, a) => a.kind === 'vote', { target: 'none' }],
  run: [(s, a) => a.kind === 'run', { campaign: 'stay' }],
  choose: [(s, a) => a.kind === 'choose', { target: 'none' }],
};

for (const [kind, [stop, args]] of Object.entries(STEPS)) {
  test(`${kind}: any allowed action changes nothing, and so does leaving kind out`, () => {
    const played = (extra) => { const g = upTo(stop, `idle-${kind}`); ok(answer(g, { ...args, ...extra })); return JSON.stringify(g.state); };
    const plain = played({ kind });
    for (const action of properties.action.enum) assert.equal(played({ kind, action }), plain, action);
    assert.equal(played({}), plain, 'no kind');
  });
}

test('every choice a seat may fill in for nothing has a value that says so; only note is always asked for', () => {
  for (const [name, field] of Object.entries(properties)) if (field.enum && name !== 'kind') assert.ok(field.enum.includes('none'), name);
  for (const kind of properties.kind.enum) if (kind !== 'night') assert.ok(properties.action.enum.includes(kind), kind);
  assert.deepEqual(required, ['note']);
  assert.equal(TOOLS.move.schema.additionalProperties, false);
});

test('a night answer is still checked: a wolf or a seer that names no seat it may pick is asked again, never given one', () => {
  for (const [step, prefer] of [['wolves', 'villager'], ['seer', 'villager']]) {
    const g = upTo((s, a) => a.kind === 'night' && s.night.step === step, `pick-${step}`, prefer);
    const s = g.state; const { seat } = current(s); const { options } = at(g);
    const picked = JSON.stringify(s.secret.picks); const mate = s.seats.find((id) => id !== seat && isWolf(s.secret.roles[id]));
    assert.ok(options.length > 3 && !options.includes(seat));
    if (step === 'wolves') assert.ok(!options.includes(mate));
    for (const target of ['none', seat, ...(step === 'wolves' ? [mate] : [])]) {
      const r = answer(g, { action: step === 'wolves' ? 'kill' : 'check', target });
      assert.equal(r.ok, false, target);
      assert.match(repairLine('night', { code: 'command_rejected', detail: r.error }), new RegExp(options[0]), 'the seat is told which ones it may pick');
      assert.equal(current(g.state).seat, seat);
      assert.equal(JSON.stringify(g.state.secret.picks), picked);
    }
    ok(answer(g, { target: options[0], action: 'pass' }));
    if (step === 'wolves') assert.equal(g.state.secret.picks[seat], options[0]); else assert.equal(g.state.secret.checks.at(-1).target, options[0]);
  }
});

test('an answer to another task than the one that is up is asked again', () => {
  const g = upTo(STEPS.vote[0], 'other');
  assert.equal(answer(g, { kind: 'speak', target: 'none' }).ok, false);
  ok(answer(g, { kind: 'vote', target: 'none' }));
});

test('the witch must say what she does; the guard may guard nobody', () => {
  const g = upTo((s, a) => a.kind === 'night' && s.night.step === 'witch', 'witch');
  for (const action of ['vote', 'none', 'kill']) assert.equal(answer(g, { action, target: 'none' }).ok, false, action);
  ok(answer(g, { action: 'pass', target: 'none' }));
  const h = upTo((s, a) => a.kind === 'night' && s.night.step === 'guard', 'guard');
  ok(answer(h, { action: 'pass', target: 'none' }));
  assert.equal(h.state.secret.guarded, null);
});

test('each night step lists the seats it may pick, dead seats and last night\'s guarded seat left out', () => {
  const g = upTo((s, a) => a.kind === 'night' && s.night.step === 'guard' && s.day === 2, 'second-guard');
  const { options } = at(g); const alive = aliveIds(g.state);
  assert.deepEqual(options, alive.filter((id) => id !== g.state.secret.lastGuard));
  assert.ok(alive.length < 12);
  const w = upTo((s, a) => a.kind === 'night' && s.night.step === 'witch', 'witch-options');
  assert.deepEqual(at(w).options, aliveIds(w.state).filter((id) => id !== current(w.state).seat));
});

test('a white wolf that names nobody it can take is asked again', () => {
  const s = upTo((x, a) => a.kind === 'speak' && a.why === 'day' && x.secret.roles[a.seat] === 'whitewolf', 'claw', 'villager', 'advanced');
  ok(answer(s, { speech: 'Enough.', explode: true }));
  while (current(s.state).why !== 'claw') {
    if (current(s.state).seat === s.state.human) { ok(s.dispatch('speak', { text: 'Bye.' })); continue; }
    bind(s); ok(answer(s, { speech: 'Bye.' }));
  }
  bind(s);
  const { seat } = current(s.state); const options = chooseOptions(s.state, seat, 'claw'); const out = s.state.out.length;
  assert.equal(answer(s, { target: 'none' }).ok, false);
  assert.equal(s.state.out.length, out);
  ok(answer(s, { target: options[1] }));
  assert.ok(s.state.out.includes(options[1]));
});
