// Going to another match never costs the one being played, and a match the player stopped stays
// stopped wherever it is opened: both are read from the save's name (save-name.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveName, readSaveName, keptSlot, newThread } from '../cards/wolf6/save-name.mjs';
import { stopNow } from '../cards/wolf6/taking.mjs';

const at = { players: 9, level: 'standard', role: 'seer', seat: 3, day: 2, when: 'd' };
const row = (key, extra, more) => ({ key, label: saveName({ ...at, ...extra }), savedAt: 1, ...more });

test('a name tells the thread, whether the game kept it and whether it is stopped; a name from before tells none', () => {
  const s = readSaveName(saveName({ ...at, thread: 'k3f9a', kept: true, stopped: true }));
  assert.deepEqual([s.thread, s.kept, s.stopped, s.role, s.day], ['k3f9a', true, true, 'seer', 2]);
  const old = readSaveName('wf1|9|standard|seer|3|2|d|');
  assert.deepEqual([old.thread, old.kept, old.stopped, old.day, old.state], ['', false, false, 2, '']);
});

test('the version before reads a new name as it always did', () => {
  // Its reader takes the first eight parts and no others.
  const [tag, players, level, role, seat, day, when, state] = saveName({ ...at, state: 'o', thread: newThread(), kept: true, stopped: true }).split('|');
  assert.deepEqual([tag, players, level, role, seat, day, when, state], ['wf1', '9', 'standard', 'seer', '3', '2', 'd', 'o']);
  assert.ok(saveName({ players: 12, level: 'standard', role: 'whitewolf', seat: 12, day: 99, when: 'n', state: 'o', thread: newThread(), kept: true, stopped: true }).length <= 100, 'the store cuts a name at 100');
});

test('a match goes back to the slot the game kept it in, never to one the player saved', () => {
  const rows = [row('hg-s1', { thread: 'aaa' }), row('hg-s2', { thread: 'bbb', kept: true }), row('hg-s3', { thread: 'aaa', kept: true })];
  assert.equal(keptSlot(rows, 'aaa'), 'hg-s3');
  assert.equal(keptSlot(rows.slice(0, 2), 'aaa'), null, 'the player\'s own save of it is left alone');
  assert.equal(keptSlot(rows, 'ccc'), null);
  assert.equal(keptSlot(rows, ''), null, 'a match without a thread has no slot of its own');
  assert.equal(keptSlot([row('hg-s1', { kept: true })], ''), null);
});

test('the slot being opened, being played, or waiting for a turn is not written over', () => {
  const kept = { thread: 'aaa', kept: true };
  assert.equal(keptSlot([row('hg-s3', kept)], 'aaa', 'hg-s3'), null);
  assert.equal(keptSlot([row('hg-s3', kept, { current: true })], 'aaa'), null);
  assert.equal(keptSlot([row('hg-s3', kept, { unsettled: true })], 'aaa'), null);
  assert.equal(keptSlot([row('hg-s1', kept, { savedAt: 5 }), row('hg-s2', kept, { savedAt: 9 })], 'aaa'), 'hg-s2', 'the newest of two');
});

test('stopped: the later of what this device noted and what the save says', () => {
  const stopped = { stopped: true }, going = { stopped: false };
  assert.equal(stopNow({ label: stopped, savedAt: 5 }), true, 'another device, or a save loaded');
  assert.equal(stopNow({ label: going, savedAt: 5 }), false);
  assert.equal(stopNow({}), false);
  assert.equal(stopNow({ note: { on: true, when: 9 }, label: going, savedAt: 5 }), true, 'closed before the stopped call was written');
  assert.equal(stopNow({ note: { on: true, when: 5 }, label: going, savedAt: 9 }), false, 'played on since on another device');
  assert.equal(stopNow({ note: { on: false, when: 9 }, label: stopped, savedAt: 5 }), false, 'went on, reloaded while the answer was coming');
  assert.equal(stopNow({ note: { on: true, when: 0 }, label: null, savedAt: 9 }), true, 'a stop noted by the version before');
});
