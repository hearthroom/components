import test from 'node:test';
import assert from 'node:assert/strict';
import { lufs, truePeakDb, phone, energy } from '../src/meter.mjs';

const SR = 48000;
const sine = (freq, amp, seconds, phase = 0) => {
  const x = new Float32Array(Math.round(SR * seconds));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin(2 * Math.PI * freq * i / SR + phase);
  return x;
};

// Observed reading is -23.3: this meter's cookbook filter design sits about 0.3 LU below the reference.
test('a 1 kHz stereo sine at -23 dBFS measures about -23 LUFS with no loudness range', () => {
  const x = sine(1000, 10 ** (-23 / 20), 6);
  const { I, LRA } = lufs(x, x);
  assert.ok(Math.abs(I + 23) <= 0.5, `I=${I}`);
  assert.ok(Math.abs(LRA) <= 0.2, `LRA=${LRA}`);
});

test('the relative gate ignores a long quiet passage', () => {
  const loud = sine(1000, 10 ** (-20 / 20), 4), quiet = sine(1000, 10 ** (-50 / 20), 4);
  const x = new Float32Array(loud.length + quiet.length);
  x.set(loud);
  x.set(quiet, loud.length);
  const alone = lufs(loud, loud).I, mixed = lufs(x, x).I;
  assert.ok(Math.abs(mixed - alone) <= 0.2, `mixed=${mixed} alone=${alone}`);
});

test('true peak finds an inter-sample peak the samples miss', () => {
  // Quarter-rate sine offset by 45 degrees: every sample is at 0.707 of the real peak.
  const x = sine(SR / 4, 0.5, 0.1, Math.PI / 4);
  const samplePeak = 20 * Math.log10(Math.max(...x.map(Math.abs)));
  const tp = truePeakDb(x);
  assert.ok(tp > samplePeak + 2, `tp=${tp} sample=${samplePeak}`);
  assert.ok(Math.abs(tp - 20 * Math.log10(0.5)) <= 0.6, `tp=${tp}`);
});

test('the phone proxy removes low bass but keeps the presence band', () => {
  const low = sine(80, 0.5, 1), mid = sine(2500, 0.5, 1);
  assert.ok(energy(phone(low)) / energy(low) < 0.01);
  assert.ok(energy(phone(mid)) / energy(mid) > 1);
});
