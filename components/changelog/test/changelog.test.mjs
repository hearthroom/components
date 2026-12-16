import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersion, normalizeEntries, createNewsGate } from '../src/changelog.mjs';

const ctx = (x = {}) => ({ conversationId: 'conv-1', generation: 1, titleVisit: 1, safe: true, busy: false, openingOnly: false, ...x });

test('SemVer orders numeric identifiers and prereleases and ignores build metadata', () => {
  for (const [a, b] of [['1.2.0', '1.10.0'], ['1.0.0-alpha.2', '1.0.0-alpha.11'], ['1.0.0-alpha', '1.0.0-beta'], ['1.0.0-1', '1.0.0-alpha'],
    ['1.0.0-rc.1', '1.0.0'], ['999999999999999999.0.0', '1000000000000000000.0.0']]) {
    assert.equal(compareVersion(a, b), -1);
    assert.equal(compareVersion(b, a), 1);
  }
  assert.equal(compareVersion('1.0.0+one', '1.0.0+two'), 0);
  for (const bad of ['1', 'v1.0.0', '01.0.0', '1.0.0-01', '1.0.0-', '1.0.0+', 'latest']) assert.throws(() => compareVersion(bad, '1.0.0'), /version/);
});

test('entries are frozen copies sorted newest first; bad dates, duplicates and size reject', () => {
  const input = [{ version: '1.0.0', date: '2026-01-01', items: ['first'] }, { version: '2.0.0', date: '2026-01-02', items: ['second'] }];
  const entries = normalizeEntries(input);
  input[0].items.push('later');
  assert.equal(entries[1].items.length, 1);
  assert.equal(entries[0].version, '2.0.0');
  assert.ok(Object.isFrozen(entries[0].items));
  assert.throws(() => normalizeEntries([...input, { ...input[0], version: '1.0.0+build' }]), /duplicate/);
  assert.throws(() => normalizeEntries([{ ...input[0], date: '2026-02-30' }]), /date/);
  assert.throws(() => normalizeEntries([{ ...input[0], items: ['  '] }]), /items/);
  assert.throws(() => normalizeEntries(input, { maxBytes: 5 }), /bytes/);
});

test('opening-only, busy, unknown safety, bad seen value or no upgrade never offers', () => {
  for (const c of [ctx({ openingOnly: true }), ctx({ busy: true }), ctx({ safe: null }), ctx({ conversationId: null }), ctx({ titleVisit: null })]) {
    const gate = createNewsGate({ currentVersion: '2.0.0' });
    gate.observe(c);
    assert.equal(gate.offer('1.0.0'), null);
  }
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  assert.equal(gate.offer('broken'), null);
  assert.equal(gate.offer('3.0.0'), null);
  assert.equal(gate.offer('2.0.0'), null);
  assert.ok(gate.offer('1.9.9'));
});

test('seen is written only after a successful present and an explicit ack', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' }), writes = [];
  gate.observe(ctx());
  const token = gate.offer('1.0.0');
  assert.ok(token);
  assert.equal(gate.ack(token, (v) => writes.push(v)).status, 'ignored');
  assert.equal(gate.present(token), true);
  const r = gate.ack(token, (v) => writes.push(v));
  assert.deepEqual(writes, ['2.0.0']);
  assert.deepEqual(r, { status: 'requested', durability: 'UNKNOWN' });
  gate.ack(token, (v) => writes.push(v));
  assert.equal(writes.length, 1);
});

test('a failed display may retry; a closed panel waits for the next title visit', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const first = gate.offer(null);
  gate.cancel(first);
  const second = gate.offer(null);
  assert.ok(second);
  gate.present(second);
  gate.cancel(second);
  assert.equal(gate.offer(null), null);
  gate.observe(ctx({ titleVisit: 2 }));
  assert.ok(gate.offer(null));
});

test('passing through unknown state on the same visit does not re-arm a presented offer', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const token = gate.offer(null);
  gate.present(token);
  gate.cancel(token);
  gate.observe({});
  gate.observe(ctx({ safe: false }));
  gate.observe(ctx());
  assert.equal(gate.offer(null), null);
});

test('late acks after a context change and forged tokens are rejected', () => {
  for (const next of [ctx({ conversationId: 'conv-2' }), ctx({ generation: 2 }), ctx({ titleVisit: 2 })]) {
    const gate = createNewsGate({ currentVersion: '2.0.0' });
    gate.observe(ctx());
    const token = gate.offer(null);
    gate.present(token);
    gate.observe(next);
    assert.equal(gate.ack(token, () => assert.fail('stale write')).status, 'ignored');
  }
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const token = gate.offer(null);
  assert.equal(gate.present({ ...token }), false);
});

test('busy invalidates a pending ack; the panel itself turning safe off does not', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const t = gate.offer(null);
  gate.present(t);
  gate.observe(ctx({ safe: false }));
  assert.equal(gate.ack(t, () => {}).status, 'requested');
  gate.observe(ctx({ titleVisit: 2 }));
  const next = gate.offer(null);
  gate.present(next);
  gate.observe(ctx({ titleVisit: 2, busy: true }));
  assert.equal(gate.ack(next, () => assert.fail('busy')).status, 'ignored');
});

test('losing eligibility between offer and present blocks presentation', () => {
  for (const changes of [{ safe: false }, { safe: null }, { openingOnly: true }]) {
    const gate = createNewsGate({ currentVersion: '2.0.0' });
    gate.observe(ctx());
    const token = gate.offer(null);
    gate.observe(ctx(changes));
    assert.equal(gate.present(token), false);
    assert.equal(gate.ack(token, () => assert.fail('not displayed')).status, 'ignored');
  }
});

test('a throwing writer keeps the ack retryable; dispose is idempotent and final', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const token = gate.offer(null);
  gate.present(token);
  assert.equal(gate.ack(token, () => { throw Error('denied'); }).status, 'error');
  assert.equal(gate.ack(token, () => {}).status, 'requested');
  gate.dispose();
  gate.dispose();
  gate.observe(ctx({ titleVisit: 2 }));
  assert.equal(gate.offer(null), null);
});

test('writer re-entry cannot clear a newer token; a late async failure is reported', async () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const old = gate.offer(null);
  gate.present(old);
  let next;
  gate.ack(old, () => { gate.observe(ctx({ generation: 2 })); next = gate.offer(null); });
  assert.equal(gate.present(next), true);
  assert.equal((await gate.ack(next, () => Promise.reject(Error('late failure')))).status, 'error');
});

test('an undefined seen version is a first run, like null', () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  assert.notEqual(gate.offer(undefined), null);
});

test('an async writer is awaited and reports the same statuses as a sync one', async () => {
  const gate = createNewsGate({ currentVersion: '2.0.0' });
  gate.observe(ctx());
  const token = gate.offer(null);
  gate.present(token);
  assert.equal((await gate.ack(token, () => Promise.resolve())).status, 'requested');
  const retry = createNewsGate({ currentVersion: '2.0.0' });
  retry.observe(ctx());
  const first = retry.offer(null);
  retry.present(first);
  const failed = await retry.ack(first, () => Promise.reject(Error('quota')));
  assert.equal(failed.status, 'error');
  assert.equal(retry.ack(first, () => {}).status, 'requested', 'a failed write leaves the shown panel acknowledgeable');
});
