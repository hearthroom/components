import test from 'node:test';
import assert from 'node:assert/strict';
import { mod12, degreeChord, nearest } from '../src/theory.mjs';

const pcs = (c) => [...c.pcs].sort((a, b) => a - b);

test('dominant seventh is always major triad plus minor seventh', () => {
  // C ionian V7 = G B D F
  assert.deepEqual(pcs(degreeChord({ tonic: 0, mode: 'ionian' }, 4, { seventh: true })), [2, 5, 7, 11]);
  // C lydian would give G B D F#; the seventh is lowered to F.
  assert.deepEqual(pcs(degreeChord({ tonic: 0, mode: 'lydian' }, 4, { seventh: true })), [2, 5, 7, 11]);
});

test('leading tone is raised in minor-like modes and phrygian keeps a perfect fifth', () => {
  // A aeolian: v = E G B; with leading tone, V = E G# B
  assert.deepEqual(pcs(degreeChord({ tonic: 9, mode: 'aeolian' }, 4, {})), [4, 7, 11]);
  assert.deepEqual(pcs(degreeChord({ tonic: 9, mode: 'aeolian' }, 4, { leading: true })), [4, 8, 11]);
  // E phrygian: v = B D F; with leading tone, V = B D# F#
  assert.deepEqual(pcs(degreeChord({ tonic: 4, mode: 'phrygian' }, 4, { leading: true })), [3, 6, 11]);
  // Major modes are unchanged.
  assert.deepEqual(pcs(degreeChord({ tonic: 0, mode: 'ionian' }, 4, { leading: true })), [2, 7, 11]);
});

test('root and flat-ninth options', () => {
  const c = degreeChord({ tonic: 2, mode: 'ionian' }, 4, { seventh: true, b9: true });
  assert.equal(c.root, 9);
  assert.ok(c.pcs.includes(mod12(2 + 8)));
  assert.equal(degreeChord({ tonic: 0, mode: 'unknown-mode' }, 1, {}).root, 2); // falls back to ionian
});

test('nearest voicing stays in range, keeps pitch classes and moves least', () => {
  const lo = 55, hi = 76;
  const first = nearest([0, 4, 7], null, lo, hi);
  assert.ok(first.every((m) => m >= lo && m <= hi));
  assert.deepEqual(new Set(first.map(mod12)), new Set([0, 4, 7]));
  const next = nearest([5, 9, 0], first, lo, hi);
  const moved = next.reduce((s, m, i) => s + Math.abs(m - first[i]), 0);
  assert.ok(moved <= 4, `moved ${moved}`); // C-E-G-C to C-F-A-C moves by step
  for (let j = 1; j < next.length; j++) assert.notEqual(next[j] - next[j - 1], 1);
});

test('a range too narrow for any voicing still yields the right pitch classes', () => {
  const v = nearest([0, 4, 7], null, 60, 64);
  assert.deepEqual(v.map(mod12).sort((a, b) => a - b), [0, 4, 7]);
  assert.ok(v.every((m) => m >= 60 && m < 72));
});
