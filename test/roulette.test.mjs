import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, hashState } from '../components/game-core/src/index.mjs';
import { roulette, seatVars, safeMove, RULES, TOOL, STEP } from '../cards/roulette/rules.mjs';

const ok = (r) => (assert.ok(r.ok, r.error), r);
const fresh = (seed = 'roulette') => createGame(roulette, {}, { seed });
const human = (seats = 2) => [{ id: 's1', kind: 'human' }, ...['s2', 's3', 's4'].slice(0, seats - 1).map((id) => ({ id, kind: 'bot', model: 'm-' + id }))];
const move = (shootTarget, useItem = 'none', quip = '') => ({ useItem, shootTarget, quip });
// Play whoever is current with a legal move until fn says stop.
function play(g, stop, pick = (s) => safeMove(s)) {
  for (let i = 0; i < 400 && !stop(g.state); i++) {
    const s = g.state;
    const me = s.seats.find((x) => x.id === s.current);
    const m = pick(s);
    ok(me.kind === 'human' ? g.dispatch('shoot', m) : g.dispatch('take_turn', m, { source: 'model' }));
  }
}

test('dealing seats players and loads a public 2 live, 4 blank first round', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(3) }));
  const s = g.state;
  assert.equal(s.phase, 'turn');
  assert.deepEqual(s.loaded, { live: 2, blank: 4 });
  assert.equal(s.chamber.length, 6);
  assert.equal(s.chamber.filter(Boolean).length, 2);
  assert.ok(s.seats.every((x) => x.hp === RULES.hearts && x.item === null), 'no items in round one');
  assert.equal(s.current, 's1');
  assert.equal(s.spectating, false);
});

test('deal refuses two humans, repeats, or a single seat', () => {
  const g = fresh();
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'human' }, { id: 's2', kind: 'human' }] }).ok, false);
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'bot' }, { id: 's1', kind: 'bot' }] }).ok, false);
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'human' }] }).ok, false);
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  assert.equal(g.state.spectating, true, 'no human means watch only');
});

test('a blank on yourself keeps the turn; a live one costs a heart and passes it', () => {
  const g = fresh('self');
  ok(g.dispatch('deal', { seats: human(2) }));
  const first = g.state.chamber[0];
  ok(g.dispatch('shoot', move('self')));
  if (first === 0) {
    assert.equal(g.state.current, 's1');
    assert.equal(g.state.seats[0].stats.selfBlanks, 1);
  } else {
    assert.equal(g.state.current, 's2');
    assert.equal(g.state.seats[0].hp, RULES.hearts - 1);
  }
  assert.equal(g.state.fired.live + g.state.fired.blank, 1);
});

test('shooting another seat always passes the turn', () => {
  const g = fresh('other');
  ok(g.dispatch('deal', { seats: human(3) }));
  const live = g.state.chamber[0] === 1;
  ok(g.dispatch('shoot', move('s2')));
  assert.equal(g.state.current, 's2');
  assert.equal(g.state.seats[1].hp, RULES.hearts - (live ? 1 : 0));
  assert.equal(g.state.seats[0].stats.shotsAtOthers, 1);
});

test('turn ownership: the model cannot move for the player and the player cannot move for a bot', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(2) }));
  assert.equal(g.dispatch('take_turn', move('s2'), { source: 'model' }).ok, false);
  ok(g.dispatch('shoot', move('s2')));
  assert.equal(g.dispatch('shoot', move('s1')).ok, false);
  assert.equal(g.dispatch('take_turn', move('s3'), { source: 'model' }).ok, false, 'no such seat');
});

test('an empty chamber reloads; items arrive from round two, one each, never stacked', () => {
  const g = fresh('reload');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }, { id: 's4', kind: 'bot' }] }));
  play(g, (s) => s.round >= 2 || s.phase === 'result');
  assert.notEqual(g.state.phase, 'result', 'seed reaches the case');
  const s = g.state;
  const total = s.loaded.live + s.loaded.blank;
  assert.ok([6, 5].includes(total));
  for (const x of s.seats.filter((y) => y.hp > 0)) assert.ok(['magnifier', 'eject'].includes(x.item));
});

test('the magnifier shows the shell to its holder only, then the same seat decides', () => {
  const g = fresh('peek');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  play(g, (s) => (s.round >= 2 && s.seats.find((x) => x.id === s.current).item === 'magnifier') || s.phase === 'result');
  assert.notEqual(g.state.phase, 'result', 'seed reaches the case');
  const who = g.state.current;
  const other = who === 's2' ? 's3' : 's2';
  const shell = g.state.chamber[0];
  ok(g.dispatch('take_turn', move('self', 'magnifier'), { source: 'model' }));
  assert.equal(g.state.current, who, 'still deciding');
  assert.equal(seatVars(g.state, who).peeked, shell ? 'live' : 'blank');
  assert.equal(seatVars(g.state, other).peeked, undefined);
  assert.equal(g.dispatch('take_turn', move('self', 'magnifier'), { source: 'model' }).ok, false, 'used up');
});

test('eject discards the shell in public and the same seat still shoots', () => {
  const g = fresh('eject');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  play(g, (s) => (s.round >= 2 && s.chamber.length > 1 && s.seats.find((x) => x.id === s.current).item === 'eject') || s.phase === 'result');
  assert.notEqual(g.state.phase, 'result', 'seed reaches the case');
  const fired = g.state.fired.live + g.state.fired.blank;
  const r = ok(g.dispatch('take_turn', move('s3', 'eject'), { source: 'model' }));
  assert.ok(r.events.some((e) => e.type === 'item' && e.item === 'eject' && typeof e.live === 'boolean'));
  assert.ok(r.events.some((e) => e.type === 'shot'));
  assert.equal(g.state.fired.live + g.state.fired.blank, fired + 2);
});

test('seat vars never carry the chamber order or anyone else\'s peek', () => {
  const g = fresh('leak');
  ok(g.dispatch('deal', { seats: [{ id: 's1', kind: 'bot' }, { id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  for (let i = 0; i < 60 && g.state.phase === 'turn'; i++) {
    const s = g.state;
    for (const id of s.seats.map((x) => x.id)) {
      const text = JSON.stringify(seatVars(s, id));
      assert.ok(!text.includes('chamber'), 'no chamber key');
      assert.ok(!/\[(?:[01],)+[01]\]/.test(text), 'no shell sequence');
      if (s.peek && s.peek.seat !== id) assert.ok(!text.includes('peeked'));
    }
    const me = s.seats.find((x) => x.id === s.current);
    ok(g.dispatch('take_turn', me.item === 'magnifier' && !s.peek ? move('self', 'magnifier') : safeMove(s), { source: 'model' }));
  }
  for (const step of Object.values(roulette.steps)) assert.equal(step.replay, 'none');
});

test('remaining counts stay correct and the match ends with one seat standing', () => {
  const g = fresh('end');
  ok(g.dispatch('deal', { seats: human(4) }));
  play(g, (s) => {
    if (s.phase === 'turn') {
      assert.equal(s.loaded.live - s.fired.live, s.chamber.filter(Boolean).length);
      assert.equal(s.loaded.blank - s.fired.blank, s.chamber.filter((x) => !x).length);
    }
    return s.phase === 'result';
  });
  const s = g.state;
  assert.equal(s.phase, 'result');
  assert.equal(s.seats.filter((x) => x.hp > 0).length, 1);
  assert.equal(s.winner, s.seats.find((x) => x.hp > 0).id);
  assert.ok(s.seats.every((x) => x.lasted >= 1));
});

test('the fallback is a legal shot for the current AI seat only', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(3) }));
  assert.equal(roulette.steps[STEP.s2].fallback(g.state), null, 'not s2\'s turn');
  ok(g.dispatch('shoot', move('s2')));
  const f = roulette.steps[STEP.s2].fallback(g.state);
  assert.equal(f.name, TOOL.name);
  ok(g.dispatch(f.name, f.args, { source: 'system' }));
});

test('quips are capped and the replay reaches the same hash', async () => {
  const g = fresh('replay');
  ok(g.dispatch('deal', { seats: human(3) }));
  ok(g.dispatch('shoot', move('s2', 'none', '我先開一槍試試看')));
  play(g, (s) => s.phase === 'result', (s) => ({ ...safeMove(s), quip: 'x'.repeat(40) }));
  assert.ok(g.state.seats.every((x) => x.lastQuip.length <= RULES.quipMax));
  assert.equal(await hashState(g.replay(g.log())), await hashState(g.state));
  ok(g.dispatch('lobby', {}));
  assert.equal(g.state.phase, 'lobby');
});
