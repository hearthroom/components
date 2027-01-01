import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, hashState } from '../components/game-core/dist/index.mjs';
import { starport, RULES, TICK_HZ, quantize } from '../cards/starport/rules.mjs';

const fresh = (seed = 'starport-test') => createGame(starport, {}, { seed });
const idle = (n) => Array.from({ length: n }, () => [0, 0, 0]);
// Steer toward a point for n ticks; dash on the ticks listed.
function steer(g, tx, ty, n, dashAt = []) {
  for (let i = 0; i < n; i++) {
    const { x, y } = g.state.ship;
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1;
    const r = assertOk(g.dispatch('step', { inputs: [[Math.round((dx / d) * 100), Math.round((dy / d) * 100), dashAt.includes(i) ? 1 : 0]] }));
    if (g.state.phase !== 'ready' && g.state.phase !== 'playing') return r;
  }
}
const assertOk = (r) => (assert.ok(r.ok, r.error), r);

test('ready waits with no clock until the first core is eaten', () => {
  const g = fresh();
  const s = g.state;
  assert.equal(s.phase, 'ready');
  assert.equal(s.cores.length, 1, 'one core ahead of the ship');
  assert.ok(s.cores[0].y < s.ship.y && s.ship.y - s.cores[0].y <= 160);
  assertOk(g.dispatch('step', { inputs: idle(8) }));
  assert.equal(g.state.phase, 'ready');
  assert.equal(g.state.left, RULES.seconds * TICK_HZ, 'clock does not run in ready');
  steer(g, s.cores[0].x, s.cores[0].y, 60);
  assert.equal(g.state.phase, 'playing');
  assert.equal(g.state.score, RULES.corePoints);
  assert.equal(g.state.cores.length, RULES.normalCores);
  assert.ok(g.state.pulse, 'pulse core spawned');
  assert.equal(g.state.buoys.length, RULES.buoysStart);
});

test('a run lasts exactly 45 seconds of ticks and ends in result', () => {
  const g = fresh();
  const c = g.state.cores[0];
  while (g.state.phase === 'ready') steer(g, c.x, c.y, 1);
  let ticks = 0;
  while (g.state.phase === 'playing') {
    assertOk(g.dispatch('step', { inputs: idle(8) }));
    ticks += 8;
    assert.ok(ticks < 2000);
  }
  assert.equal(g.state.phase, 'result');
  assert.ok(ticks >= RULES.seconds * TICK_HZ && ticks < RULES.seconds * TICK_HZ + 8);
  assert.equal(g.state.left, 0);
  assert.equal(g.dispatch('step', { inputs: idle(1) }).ok, false, 'no steps after result');
});

test('buoys bump instead of killing and reset the combo', () => {
  const g = fresh('bump');
  steer(g, g.state.cores[0].x, g.state.cores[0].y, 60);
  // Drive into the first buoy.
  let bumped = false;
  for (let i = 0; i < 200 && !bumped; i++) {
    const { x, y } = g.state.ship, t = g.state.buoys[0];
    const dx = t.x - x, dy = t.y - y, d = Math.hypot(dx, dy) || 1;
    assertOk(g.dispatch('step', { inputs: [[Math.round((dx / d) * 100), Math.round((dy / d) * 100), 0]] }));
    bumped = g.state.bumps > 0;
  }
  assert.ok(bumped, 'ship reached a buoy');
  assert.equal(g.state.phase, 'playing', 'still alive');
  assert.equal(g.state.combo, 0);
  assert.ok(g.state.ship.inv > 0, 'brief invulnerability');
});

test('the pulse core is only taken with a dash; without one the ring pushes back', () => {
  const g = fresh('pulse');
  steer(g, g.state.cores[0].x, g.state.cores[0].y, 60);
  const p = g.state.pulse;
  const before = g.state.score;
  // Plain approach: ring keeps the ship out.
  steer(g, p.x, p.y, 90);
  const { x, y } = g.state.ship;
  assert.ok(Math.hypot(p.x - x, p.y - y) >= RULES.ringRadius, 'ship held outside the ring');
  assert.equal(g.state.pulse.x, p.x, 'pulse core untouched');
  // Dash through.
  const scored = g.state.score;
  steer(g, p.x, p.y, 30, [0]);
  assert.ok(g.state.score >= scored + RULES.pulsePoints, 'dash takes the pulse core');
  assert.ok(g.state.dashes >= 1);
  assert.ok(before <= scored);
});

test('dash has a cooldown', () => {
  const g = fresh();
  assertOk(g.dispatch('step', { inputs: [[0, -100, 1]] }));
  assert.equal(g.state.ship.dash, RULES.dashTicks - 1);
  const cool = g.state.ship.cool;
  assert.ok(cool > 0);
  assertOk(g.dispatch('step', { inputs: [[0, -100, 1]] }));
  assert.equal(g.state.dashes, 1, 'second press during cooldown is ignored');
});

test('scheme records every control scheme used this run', () => {
  const g = fresh();
  assertOk(g.dispatch('scheme', { scheme: 'touch' }));
  assertOk(g.dispatch('scheme', { scheme: 'kbm' }));
  assertOk(g.dispatch('scheme', { scheme: 'kbm' }));
  assert.deepEqual(g.state.schemes, ['touch', 'kbm']);
  assert.equal(g.dispatch('scheme', { scheme: 'pad' }).ok, false);
});

test('again keeps the best score and returns to a safe ready', () => {
  const g = fresh();
  steer(g, g.state.cores[0].x, g.state.cores[0].y, 60);
  while (g.state.phase === 'playing') assertOk(g.dispatch('step', { inputs: idle(8) }));
  const best = g.state.best;
  assert.ok(best >= RULES.corePoints);
  assertOk(g.dispatch('again', {}));
  assert.equal(g.state.phase, 'ready');
  assert.equal(g.state.score, 0);
  assert.equal(g.state.best, best);
  assert.deepEqual(g.state.schemes, []);
});

test('the same seed and log replay to the same state hash and trail', async () => {
  const g = fresh('replay');
  assertOk(g.dispatch('scheme', { scheme: 'kbm' }));
  steer(g, g.state.cores[0].x, g.state.cores[0].y, 60);
  for (let k = 0; k < 40 && g.state.phase === 'playing'; k++) {
    const c = g.state.cores[k % g.state.cores.length];
    steer(g, c.x, c.y, 12, k % 5 === 0 ? [0] : []);
  }
  while (g.state.phase === 'playing') assertOk(g.dispatch('step', { inputs: idle(8) }));
  const replayed = g.replay(g.log());
  assert.equal(await hashState(replayed), await hashState(g.state));
  assert.ok(replayed.trail.length > 10, 'trail recorded for the visual replay');
  const other = fresh('replay');
  assert.equal(await hashState(other.replay(g.log())), await hashState(g.state), 'a new instance replays the same');
});

test('quantize maps an input vector into the integer step schema', () => {
  assert.deepEqual(quantize({ x: 0.82, y: -0.57 }, true), [82, -57, 1]);
  assert.deepEqual(quantize({ x: 2, y: -3 }, false), [100, -100, 0]);
  assert.deepEqual(quantize({ x: 0.001, y: 0 }, false), [0, 0, 0]);
});

test('state stays small enough for a checkpoint', () => {
  const g = fresh();
  steer(g, g.state.cores[0].x, g.state.cores[0].y, 60);
  while (g.state.phase === 'playing') assertOk(g.dispatch('step', { inputs: idle(8) }));
  assert.ok(JSON.stringify(g.state).length < 8000);
});

test('arena fits the field to the screen before the run and stays fixed after', () => {
  const g = fresh('arena');
  assertOk(g.dispatch('arena', { w: 1440, h: 780 }));
  const s = g.state;
  assert.deepEqual(s.arena, { w: 1440, h: 780 });
  assert.equal(s.ship.x, 720);
  assert.equal(s.ship.y - s.cores[0].y, RULES.firstCoreAhead);
  assert.equal(g.dispatch('arena', { w: 200, h: 780 }).ok, false, 'below the minimum');
  assertOk(g.dispatch('step', { inputs: idle(1) }));
  assert.equal(g.dispatch('arena', { w: 390, h: 640 }).ok, false, 'fixed once the field moves');
  steer(g, s.cores[0].x, s.cores[0].y, 80);
  assert.equal(g.state.phase, 'playing');
  for (const p of [...g.state.cores, g.state.pulse, ...g.state.buoys]) {
    assert.ok(p.x >= 0 && p.x <= 1440 && p.y >= 0 && p.y <= 780, 'spawned inside the field');
  }
  while (g.state.phase === 'playing') assertOk(g.dispatch('step', { inputs: idle(8) }));
  assertOk(g.dispatch('again', {}));
  assert.deepEqual(g.state.arena, { w: 1440, h: 780 }, 'again keeps the field');
});

test('waiting in ready keeps only a short approach trail', () => {
  const g = fresh('idle-trail');
  for (let i = 0; i < 600; i++) assertOk(g.dispatch('step', { inputs: [[i % 2 ? 40 : -40, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] }));
  assert.equal(g.state.phase, 'ready');
  assert.ok(g.state.trail.length <= RULES.readyTrail, `trail ${g.state.trail.length}`);
});
