import test from 'node:test';
import assert from 'node:assert/strict';
import { boast } from '../src/copy.mjs';
test('both vow panels use language-specific spacing and quotation marks', () => {
  assert.equal(boast('hello', 'en'), 'Your boast “hello”');
  assert.equal(boast('다', 'ko'), '내 큰소리 ‘다’');
  assert.equal(boast('い', 'ja'), 'あなたの大口「い」');
  assert.equal(boast('挑戰', 'zh-Hant'), '你的狂言「挑戰」');
  assert.equal(boast('挑战', 'zh-Hans'), '你的狂言“挑战”');
});
