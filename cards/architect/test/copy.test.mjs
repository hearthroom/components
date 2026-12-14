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
