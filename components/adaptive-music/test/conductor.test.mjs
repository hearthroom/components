import test from 'node:test';
import assert from 'node:assert/strict';
import { Conductor, INST, hz } from '../src/conductor.mjs';

// Synthetic score data.
const data = () => ({
  scene: { layer: 'calm' },
  idioms: { common: { tonic: 0, mode: 'ionian', lead: 'clarinet' }, minor: { tonic: 9, mode: 'aeolian', lead: 'violin' } },
  layers: { calm: { bpm: 80, pad: 'strings', voices: 3, drums: false }, tense: { bpm: 100, pad: 'brass', voices: 4, drums: true, mode: 'harmonic' } },
  motifs: { common: [[0, 1], [2, 1], [4, 1], [null, 1]], alt: [[4, 2], [2, 2]] },
  effects: { ping: { notes: [['pluck', 4, 0, 0.1, 0.8]] } },
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true } },
});

test('the initial scene must name a layer', () => {
  assert.throws(() => new Conductor({ ...data(), scene: { layer: 'missing' } }), /layer/);
  const c = new Conductor(data());
  assert.deepEqual(c.scene, { idiom: 'common', motif: 'common', layer: 'calm' });
  assert.equal(c.bpm, 80);
});

test('bars are four beats and the first phrase is I-IV-V-I with V as a seventh', () => {
  const c = new Conductor(data());
  const bars = [0, 1, 2, 3].map(() => c.compose());
  assert.deepEqual(bars.map((b) => b.chord.label), ['deg0', 'deg3', 'deg4', 'deg0']);
  assert.equal(bars[2].chord.pcs.length, 4);
  assert.ok(Math.abs(bars[0].seconds - 4 * 60 / 80) < 1e-9);
  for (const n of bars[0].notes) assert.equal(n.id, INST[n.inst]);
});

test('scene changes wait for the phrase boundary, then crossfade over three bars', () => {
  const c = new Conductor(data());
  c.compose();
  c.set({ layer: 'tense' });
  assert.equal(c.compose().scene.layer, 'calm');
  c.compose(); c.compose();
  const switched = c.compose(); // bar 4
  assert.equal(switched.scene.layer, 'tense');
  const harmony = (bar) => bar.notes.filter((n) => n.role === 'harmony');
  assert.ok(harmony(switched).some((n) => n.inst === 'strings'), 'previous scene still sounding');
  assert.ok(harmony(switched).some((n) => n.inst === 'brass'));
  assert.ok(switched.bpm > 80 && switched.bpm <= 84, 'tempo moves at most 4 bpm per bar');
  c.compose(); c.compose(); c.compose();
  assert.ok(!harmony(c.compose()).some((n) => n.inst === 'strings'), 'crossfade finished');
});

test('a layer mode overrides the idiom mode', () => {
  const c = new Conductor({ ...data(), scene: { layer: 'tense', idiom: 'minor' } });
  assert.deepEqual(c.tonality, { tonic: 9, mode: 'harmonic' });
  assert.deepEqual(new Conductor(data()).tonality, { tonic: 0, mode: 'ionian' });
});

test('scene pad and accent fields change the instruments without a crossfade', () => {
  const c = new Conductor({ ...data(), scene: { layer: 'calm', pad: 'piano', accent: 'horn' } });
  const bar = c.compose();
  assert.ok(bar.notes.filter((n) => n.role === 'harmony').every((n) => n.inst === 'piano'));
  assert.equal(bar.notes.filter((n) => n.role === 'accent' && n.inst === 'horn').length, 2);
});

test('waiting music suspends, then pedals on a tonic sus4, then resolves V-I when the wait ends', () => {
  const c = new Conductor(data());
  c.wait(20);
  let bar = c.compose();
  assert.equal(bar.waitStage, 'suspended');
  assert.equal(bar.notes.filter((n) => n.role === 'wait-tick').length, 4);
  c.wait(70);
  bar = c.compose();
  assert.equal(bar.waitStage, 'pedal');
  assert.deepEqual([...bar.chord.pcs].sort((a, b) => a - b), [0, 5, 7]);
  assert.ok(!bar.notes.some((n) => n.role === 'melody'));
  c.wait(0);
  assert.deepEqual([c.compose().chord.label, c.compose().chord.label], ['deg4', 'deg0']);
});

test('the melody follows the motif in the current scale', () => {
  const c = new Conductor(data());
  const melody = c.compose().notes.filter((n) => n.role === 'melody');
  assert.deepEqual(melody.map((n) => n.midi), [60, 64, 67]);
  assert.ok(melody.every((n) => n.inst === 'clarinet'));
});

test('effects adapt thirds to the mode and clamp pan and intensity', () => {
  const major = new Conductor(data()).effect('ping', { pan: 5, intensity: 0 });
  assert.equal(major[0].midi, 64);
  assert.equal(major[0].pan, 1);
  assert.equal(major[0].vel, 0.8 * 0.25);
  assert.equal(major[0].bus, 1);
  const minor = new Conductor({ ...data(), scene: { layer: 'calm', idiom: 'minor' } }).effect('ping');
  assert.equal(minor[0].midi, 60 + 9 + 3);
  assert.equal(new Conductor(data()).effect('alarm')[0].role, 'alarm');
  assert.deepEqual(new Conductor(data()).effect('unknown'), []);
  assert.equal(hz(69), 440);
});

test('an unknown layer is refused at once and the music keeps playing', () => {
  const c = new Conductor(data());
  assert.throws(() => c.set({ layer: 'missing' }), /layer/);
  for (let i = 0; i < 8; i++) assert.ok(c.compose().notes.length >= 0);
  assert.equal(c.scene.layer, data().scene.layer);
});
