import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollection } from '../src/collection.mjs';

const catalog = [{ id: 'item-a', actor: 'actor-a' }, { id: 'item-b', actor: 'actor-b' }];

function env(initial = null, extra = {}) {
  let raw = initial, writes = 0;
  const storage = { get: () => raw, set: (_key, value) => { writes++; raw = value; }, flush: () => {} };
  const core = createCollection({ catalog, storage, key: 'demo', ...extra });
  core.observe({ conversationId: 'conv-1', generation: 1 });
  return { core, storage, get raw() { return raw; }, get writes() { return writes; } };
}
const event = (x = {}) => ({ id: 'item-a', actor: 'actor-a', completed: true, presented: true, conversationId: 'conv-1', generation: 1, ...x });

test('only a completed, presented event from the catalogued actor is written', () => {
  for (const e of [event({ id: 'missing' }), event({ actor: 'actor-b' }), event({ completed: false }), event({ presented: false }),
    event({ conversationId: 'other' }), event({ generation: 0 })]) {
    const a = env();
    assert.equal(a.core.record(e).status, 'rejected');
    assert.equal(a.writes, 0);
  }
  const a = env();
  assert.equal(a.core.record(event()).status, 'requested');
  assert.deepEqual(a.core.read().ids, ['item-a']);
  assert.equal(a.writes, 1);
});

test('replays and forks of the same ID are duplicates and store no event history', () => {
  const a = env();
  a.core.record(event());
  for (let i = 0; i < 50; i++) assert.equal(a.core.record(event()).status, 'duplicate');
  a.core.observe({ conversationId: 'fork', generation: 2 });
  assert.equal(a.core.record(event({ conversationId: 'fork', generation: 2 })).status, 'duplicate');
  assert.equal(a.writes, 1);
  assert.deepEqual(Object.keys(a.raw).sort(), ['ids', 'schemaVersion']);
});

test('invalid, future and oversize stored values block writes and stay untouched', () => {
  const big = '\u20ac'.repeat(30000); // 3 UTF-8 bytes each
  for (const raw of [{ schemaVersion: 2, ids: [] }, { schemaVersion: 1, ids: ['Not An Id'] }, { schemaVersion: 1, ids: ['item-a', 'item-a'] }, 'bad',
    { schemaVersion: 1, ids: [], extra: big }]) {
    const a = env(raw);
    const before = JSON.stringify(a.raw);
    assert.equal(a.core.record(event()).status, 'blocked');
    assert.equal(a.writes, 0);
    assert.equal(JSON.stringify(a.raw), before);
  }
  assert.equal(env({ schemaVersion: 2, ids: [] }).core.read().status, 'future');
  assert.equal(env({ schemaVersion: 1, ids: [], extra: big }).core.read().status, 'oversize');
});

test('unknown keys survive a write and the UTF-8 byte budget rejects growth', () => {
  const a = env({ schemaVersion: 1, ids: [], extra: { keep: true } });
  a.core.record(event());
  assert.deepEqual(a.raw.extra, { keep: true });
  const b = env(null, { maxBytes: 30 });
  assert.deepEqual(b.core.record(event()), { status: 'blocked', reason: 'limits' });
  assert.equal(b.writes, 0);
});

test('each record merges the current stored value, not stale instance state', () => {
  const a = env();
  a.storage.set('demo', { schemaVersion: 1, ids: ['item-b'], external: true });
  a.core.record(event());
  assert.deepEqual(a.core.read().ids, ['item-a', 'item-b']);
  assert.equal(a.raw.external, true);
});

test('set or flush failures never claim durable success', () => {
  const a = env();
  a.storage.set = () => { throw Error('denied'); };
  assert.equal(a.core.record(event()).status, 'unknown');
  assert.deepEqual(a.core.read().ids, []);
  const b = env();
  b.storage.flush = () => { throw Error('rate'); };
  const result = b.core.record(event());
  assert.equal(result.status, 'unknown');
  assert.equal(result.durability, 'UNKNOWN');
  assert.equal(env().core.record(event()).durability, 'UNKNOWN');
});

test('unavailable storage, unknown context, bad limits and dispose fail closed', () => {
  const a = env();
  a.storage.get = () => { throw Error('offline'); };
  assert.equal(a.core.read().status, 'unavailable');
  assert.equal(a.core.record(event()).status, 'blocked');
  const b = env();
  b.core.observe({});
  assert.equal(b.core.record(event()).status, 'rejected');
  b.core.dispose();
  b.core.dispose();
  b.core.observe({ conversationId: 'conv-1', generation: 1 });
  assert.equal(b.core.record(event()).status, 'rejected');
  assert.throws(() => env(null, { maxBytes: 70000 }), /limits/);
  assert.throws(() => createCollection({ catalog: [...catalog, catalog[0]], storage: b.storage, key: 'demo' }), /catalog/);
  assert.throws(() => createCollection({ catalog, storage: b.storage, key: 'Bad Key' }), /storage/);
});

test('separate keys keep separate sets and read results are frozen', () => {
  const values = {};
  const storage = { get: (k) => values[k], set: (k, v) => { values[k] = v; } };
  const a = createCollection({ catalog, storage, key: 'alpha' });
  const b = createCollection({ catalog, storage, key: 'beta' });
  for (const c of [a, b]) c.observe({ conversationId: 'conv-1', generation: 1 });
  a.record(event());
  b.record(event({ id: 'item-b', actor: 'actor-b' }));
  assert.deepEqual(a.read().ids, ['item-a']);
  assert.deepEqual(b.read().ids, ['item-b']);
  assert.ok(Object.isFrozen(a.read().ids));
});

test('async storage is awaited and reports the same statuses as sync storage', async () => {
  const a = env();
  a.storage.set = () => Promise.resolve();
  assert.equal((await a.core.record(event())).status, 'requested');
  const b = env();
  b.storage.set = () => Promise.reject(Error('quota'));
  const failed = await b.core.record(event());
  assert.equal(failed.status, 'unknown');
  assert.equal(failed.durability, 'UNKNOWN');
  const c = env();
  c.storage.flush = () => Promise.resolve();
  assert.equal((await c.core.record(event())).status, 'requested');
});

test('an id removed from the catalog is skipped on read and kept in storage', () => {
  const a = env({ schemaVersion: 1, ids: ['item-a', 'retired'] });
  assert.equal(a.core.read().status, 'ok');
  assert.deepEqual(a.core.read().ids, ['item-a']);
  assert.equal(a.core.record(event({ id: 'item-b', actor: 'actor-b' })).status, 'requested');
  assert.deepEqual(a.raw.ids, ['item-a', 'item-b', 'retired']);
  const back = createCollection({ catalog: [...catalog, { id: 'retired', actor: 'actor-a' }], storage: a.storage, key: 'demo' });
  assert.deepEqual(back.read().ids, ['item-a', 'item-b', 'retired']);
});
