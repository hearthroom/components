import assert from 'node:assert/strict';
import test from 'node:test';
import { assetApi } from '../components/game-core/src/assets.mjs';

const relay = '/gh/fixture/assets/' + 'a'.repeat(40) + '/pickup.wav?h=' + 'b'.repeat(64) + '&n=3&s=' + 'c'.repeat(43);
const bytes = [11, 22, 33];

function audioAssets(url, emit = () => {}) {
  return assetApi({ version: 1, assets: { pickup: { kind: 'audio', group: 'sounds', url } } }, emit);
}

test('audio preload and playback share a fetch without waiting for a media element', async (t) => {
  const href = 'https://assets.example.test/pickup.wav';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    return new Response(Uint8Array.from(bytes), { headers: { 'Cache-Control': 'no-store' } });
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: class {
    constructor() { throw new Error('Media playback requires interaction'); }
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'Audio', descriptor);
    else delete globalThis.Audio;
  });

  const assets = audioAssets(href);
  const [, first] = await Promise.all([
    assets.preload('sounds'), Promise.resolve().then(() => assets.audioBytes('pickup')),
  ]);
  assert.deepEqual([...new Uint8Array(first)], bytes);
  structuredClone(first, { transfer: [first] });
  const second = await assets.audioBytes('pickup');
  assert.deepEqual([...new Uint8Array(second)], bytes);
  assert.deepEqual(requests, [href]);
});

test('audio relay retries once and reports the error from its final response', async (t) => {
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'https://c123.example.test' } });
  t.after(() => { delete globalThis.location; });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    return new URL(url).searchParams.has('relay') ?
      new Response(null, { status: 404, headers: { 'X-HR-Relay-Error': 'source_missing' } }) :
      new Response(null, { status: 503, headers: { 'X-HR-Relay-Error': 'source_rate_limited' } });
  });
  const events = [];
  const assets = audioAssets(relay, (type, data) => events.push([type, data]));
  await assert.rejects(assets.preload('sounds'), /source_missing/);
  assert.equal(requests.length, 2);
  assert.equal(new URL(requests[0]).searchParams.has('relay'), false);
  assert.equal(new URL(requests[1]).searchParams.get('relay'), '1');
  assert.deepEqual(events, [
    ['asset:fallback', { key: 'pickup' }],
    ['asset:missing', { key: 'pickup', code: 'source_missing' }],
  ]);
});
