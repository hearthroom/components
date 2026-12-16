import test from 'node:test';
import assert from 'node:assert/strict';
import { graph, SoundEngine, defaults } from '../src/runtime.mjs';

// Minimal Web Audio stand-in recording parameter automation and node creation.
function param(value = 1) {
  const p = { value, events: [] };
  for (const name of ['setTargetAtTime', 'setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'cancelScheduledValues']) {
    p[name] = (...args) => { p.events.push([name, ...args]); };
  }
  return p;
}
function fakeContext() {
  const created = [];
  const node = (kind, extra = {}) => {
    const n = { kind, connect() {}, disconnect() {}, ...extra };
    created.push(n);
    return n;
  };
  return {
    created, state: 'running', currentTime: 10, destination: node('destination'),
    createGain: () => node('gain', { gain: param() }),
    createDynamicsCompressor: () => node('compressor', { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createOscillator: () => node('osc', { frequency: param(), start() {}, stop() {} }),
    createStereoPanner: () => node('pan', { pan: param() }),
    createBiquadFilter: () => node('filter', { frequency: param() }),
  };
}
const score = () => ({
  scene: { layer: 'calm' },
  idioms: { common: { tonic: 0, mode: 'ionian', lead: 'clarinet' } },
  layers: { calm: { bpm: 80, pad: 'strings', voices: 3, drums: false } },
  motifs: { common: [[0, 4]] },
  effects: { tap: { notes: [['pluck', 0, 0, 0.1, 0.5]] }, alert: { notes: [['horn', 0, 0, 0.3, 0.5]], essential: true, duck: true } },
});

test('graph starts at exact levels and clamps settings into 0..1', () => {
  const ctx = fakeContext();
  const g = graph(ctx, { music: 0.3 });
  assert.equal(g.master.gain.value, defaults.master);
  assert.equal(g.music.gain.value, 0.3);
  g.set({ master: 2, sfx: -1, music: NaN, reduced: 1 });
  assert.deepEqual([g.state.master, g.state.sfx, g.state.music, g.state.reduced], [1, 0, 0, true]);
  assert.deepEqual(g.master.gain.events.at(-1), ['setTargetAtTime', 1, 10, 0.025]);
});

test('reduced mode plays only essential cues and only ducking cues dip the music bus', () => {
  const ctx = fakeContext();
  const engine = new SoundEngine(ctx, score(), { forceFallback: true });
  const oscillators = () => ctx.created.filter((n) => n.kind === 'osc').length;

  engine.effect('tap');
  assert.equal(oscillators(), 1);
  assert.equal(engine.g.duck.gain.events.length, 0);

  engine.effect('alert');
  assert.equal(oscillators(), 2);
  assert.ok(engine.g.duck.gain.events.some(([name, v]) => name === 'linearRampToValueAtTime' && v === 0.5));

  engine.g.set({ reduced: true });
  engine.effect('tap');
  assert.equal(oscillators(), 2);
  engine.effect('alert');
  assert.equal(oscillators(), 3);
});

test('effects are silent unless the context is running', () => {
  const ctx = fakeContext();
  const engine = new SoundEngine(ctx, score(), { forceFallback: true });
  ctx.state = 'suspended';
  engine.effect('alert');
  assert.equal(ctx.created.filter((n) => n.kind === 'osc').length, 0);
});

test('waiting generation phases feed the conductor and other phases end the wait', () => {
  const engine = new SoundEngine(fakeContext(), score(), { forceFallback: true });
  engine.generation('thinking', 1000);
  engine.generation('writing', 5000);
  assert.equal(engine.waitStart, 1000);
  engine.conductor.wait(30);
  engine.generation('idle');
  assert.equal(engine.waitStart, null);
  assert.equal(engine.conductor.arrival, 2);
  assert.equal(engine.state().phase, 'idle');
});

test('the worklet registers the processor name the runtime asks for', async () => {
  const { readFile } = await import('node:fs/promises');
  const vm = await import('node:vm');
  const names = [];
  const context = { AudioWorkletProcessor: class {}, registerProcessor: (name) => names.push(name) };
  vm.runInNewContext(await readFile(new URL('../src/synth-worklet.js', import.meta.url), 'utf8'), context);
  const { PROCESSOR_NAME } = await import('../src/runtime.mjs');
  assert.deepEqual(names, [PROCESSOR_NAME]);
});

test('dispose leaves the card-owned AudioContext open', async () => {
  const ctx = fakeContext();
  let closed = 0;
  Object.assign(ctx, { close: async () => { closed++; }, removeEventListener() {} });
  const saved = globalThis.document;
  globalThis.document = { removeEventListener() {} };
  try {
    const engine = new SoundEngine(ctx, score(), { forceFallback: true });
    await engine.dispose();
    assert.equal(closed, 0);
    assert.equal(engine.state().synth, 'webaudio');
  } finally { globalThis.document = saved; }
});
