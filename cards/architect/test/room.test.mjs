import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rooms, compile, solve, slide, start, orient, actions, choose } from '../src/room.mjs';

test('the first inversion smashes the speaker and opens the shortcut without a switch', () => {
  const r = compile(rooms[0]);
  const up = slide(r, start(r), 2);
  assert.equal(up.hero, 60);
  assert.equal(up.hit, true);
  assert.equal(up.open, true);
  assert.equal(up.plate, false);
  assert.equal(slide(r, up, 1).won, true);
});
test('every preset is traversable and every solution can be executed on the grid', () => {
  for (const plan of rooms) {
    const r = compile(plan),
      path = solve(r);
    assert.ok(path.length >= 2);
    assert.equal(path.reduce((s, d) => slide(r, s, d), start(r)).won, true);
  }
  assert.equal(slide(compile(rooms[0]), start(compile(rooms[0])), -3).plate, true);
});
test('overlap, out-of-grid, orphan portal and unreachable layouts never reach play', () => {
  for (const blocks of [
    'wall:48',
    'coin:64',
    'portal:4',
    'wall:49,52,32',
    'wall:4 coin:4',
    'switch:7,7',
    '__proto__:5',
    'wall:-1',
    'wall:NaN',
  ]) {
    const room = choose(blocks, 1);
    assert.equal(room.replaced, true, blocks);
    assert.ok(solve(compile(room.blocks)));
  }
  assert.equal(choose('switch:52 coin:56', 1).replaced, false);
});
test('wax slides through honey, spikes repel from their active side and portals preserve direction', () => {
  const run = (blocks) => {
    const r = compile(blocks);
    return slide(r, start(r), 2);
  };
  assert.equal(run('honey:56').hero, 56);
  assert.equal(run('wax:52 honey:56').hero, 60);
  assert.equal(run('spike:56').hero, 52);
  assert.equal(run('portal:52,1').hero, 13);
  assert.equal(run('coin:52').coin, true);
  assert.equal(run('box:52 wall:60').hero, 52);
  assert.equal(run('speaker:52 crack:56').open, true);
});
test('orientation stays a right-handed basis and can express all six gravities', () => {
  const seen = new Set(['1,2,3']),
    queue = [[1, 2, 3]];
  for (const basis of queue)
    for (const a of actions) {
      const next = orient(basis, a);
      assert.equal(new Set(next.map(Math.abs)).size, 3);
      if (!seen.has(next.join())) {
        queue.push(next);
        seen.add(next.join());
      }
    }
  assert.equal(seen.size, 24);
  assert.equal(new Set(queue.map((b) => b[1])).size, 6);
  assert.deepEqual(orient([1, 2, 3], 'flip'), [1, -2, -3]);
});
