// The committed dist/adaptive_synth.wasm is what cards download. CI with Rust rebuilds
// it byte for byte; this test runs everywhere and checks that it still exports every
// function the worklet calls, so the two cannot drift apart unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../', import.meta.url);
const wasm = readFileSync(new URL('dist/adaptive_synth.wasm', dir));
const worklet = readFileSync(new URL('dist/synth-worklet.js', dir), 'utf8');

test('the published wasm exports what the worklet calls and renders sound', () => {
  const used = [...new Set([...worklet.matchAll(/this\.x\.([a-z_]+)/g)].map((m) => m[1]))].sort();
  assert.ok(used.includes('render') && used.includes('memory'), 'worklet usage found');
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(wasm), {});
  for (const name of used) assert.ok(name in exports, name + ' is exported');

  exports.init(48000);
  exports.note(0, 0, 440, 0.5, 0.8, 0);
  const ptr = exports.render(0, 128);
  const out = new Float32Array(exports.memory.buffer, ptr, 128 * 4);
  assert.ok(out.some((v) => v !== 0), 'a note produces samples');
  assert.ok(out.every(Number.isFinite), 'samples are finite');
});
