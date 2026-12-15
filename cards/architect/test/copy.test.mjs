import test from 'node:test';
import assert from 'node:assert/strict';
import { boast } from '../src/copy.mjs';
test('both vow panels use language-specific spacing and quotation marks', () => {
  assert.equal(boast('hello', 'en'), 'Your boast “hello”');
  assert.equal(boast('다', 'ko'), '내 큰소리 ‘다’');
  assert.equal(boast('い', 'ja'), 'あなたの大口「い」');
  assert.equal(boast('挑戰', 'zh-Hant'), '你的狠話「挑戰」');
  assert.equal(boast('挑战', 'zh-Hans'), '你的狠话“挑战”');
});
import messages from '../src/messages.json' with { type: 'json' };
test('reconciliation, credit denial and the free final report are available in five locales', () => {
  for (const dict of Object.values(messages)) {
    for (const key of [
      'newerProgress',
      'progressUnverified',
      'earlyNote',
      'tryLater',
      'waitSeconds',
      'endRun',
      'noAnswer',
      'insufficient',
      'finishLocal',
      'localNote',
      'reconciling',
      'reconcile',
    ])
      assert.ok(dict[key]?.trim(), key);
    assert.match(dict.localNote, /\{n\}/);
    assert.match(dict.waitSeconds, /\{n\}/);
  }
});

test('board reactions resolve only action cues, while the next room and report keep their own text', async () => {
  const { translated, strings } = await import('../src/copy.mjs');
  const s = {
    phase: 'play', index: 1, stats: { turns: 1 },
    reactions: { obey: 'plans', defy: 'dungeon', chaos: 'waiting' },
  };
  const line = (value, extra = {}) => translated({ ...s, line: value, ...extra }, 'line');
  assert.equal(line('plans'), strings.actionLines.flip[1]);
  assert.equal(line('dungeon'), strings.actionLines.frantic[1]);
  assert.equal(line('waiting', { idle: true }), strings.actionLines.idle[0]);
  assert.equal(line('waiting', { stats: { turns: 20 } }), strings.actionLines.idle[1]);
  assert.equal(line('New room', { stats: { turns: 0 } }), 'New room');
  assert.equal(line('Inspection', { phase: 'report' }), 'Inspection');
  for (const copy of Object.values(messages))
    for (const group of ['flip', 'frantic', 'idle'])
      assert.equal(copy.actionLines[group].filter((text) => text.trim()).length, 2);
});
