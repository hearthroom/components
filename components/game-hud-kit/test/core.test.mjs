import test from 'node:test';
import assert from 'node:assert/strict';
import { siteOf, componentUrl, guideUrl, drawerItems, installCommand, copyText } from '../src/core.mjs';
import { HUD_TEXT, hudLocale } from '../src/copy.mjs';

test('the site comes from the card sandbox host, the site hosts, or the default', () => {
  assert.equal(siteOf('c106853.sukisuki.ai'), 'sukisuki.ai');
  assert.equal(siteOf('c106851.qimengchat.com'), 'qimengchat.com');
  assert.equal(siteOf('cab12-x.hearthroom.club'), 'hearthroom.club');
  assert.equal(siteOf('play.sukisuki.ai'), 'sukisuki.ai');
  assert.equal(siteOf('www.hearthroom.club'), 'hearthroom.club');
  assert.equal(siteOf('sukisuki.ai'), 'sukisuki.ai');
  for (const local of ['localhost', '127.0.0.1', '', 'c1.localhost']) assert.equal(siteOf(local), 'sukisuki.ai', local);
});

test('component pages follow the site language prefix', () => {
  const at = (locale) => componentUrl('official/virtual-input', { hostname: 'c106853.sukisuki.ai', locale });
  assert.equal(at('zh-Hant'), 'https://sukisuki.ai/games/components/official/virtual-input');
  assert.equal(at('zh-Hans'), 'https://sukisuki.ai/zh-Hans/games/components/official/virtual-input');
  assert.equal(at('en'), 'https://sukisuki.ai/en/games/components/official/virtual-input');
  assert.equal(at('ko'), 'https://sukisuki.ai/ko/games/components/official/virtual-input');
  assert.equal(componentUrl('official/game-core', { hostname: 'localhost' }), 'https://sukisuki.ai/games/components/official/game-core');
  assert.throws(() => componentUrl('virtual-input'), /official\/<name>/);
});

test('the guide link lives on the CLI site with its own prefixes', () => {
  assert.equal(guideUrl({ hostname: 'c106853.sukisuki.ai', locale: 'zh-Hant' }), 'https://cli.sukisuki.ai/zh-Hant/guides/games/');
  assert.equal(guideUrl({ hostname: 'c1.hearthroom.club', locale: 'en' }), 'https://cli.hearthroom.club/guides/games/');
  assert.equal(guideUrl({ hostname: 'localhost', locale: 'ja' }), 'https://cli.sukisuki.ai/ja/guides/games/');
});

test('drawer rows keep the card order, drop repeats and fill the install command', () => {
  const rows = drawerItems([
    { id: 'official/virtual-input', name: 'Controls', role: 'Stick and dash' },
    { id: 'official/game-core', name: 'Core', role: 'Rules', installCmd: 'hearthroom component add official/game-core@1.0.1' },
    { id: 'official/virtual-input', name: 'again' },
    null,
  ], { hostname: 'c1.sukisuki.ai', locale: 'en' });
  assert.deepEqual(rows.map((r) => r.id), ['official/virtual-input', 'official/game-core']);
  assert.equal(rows[0].command, installCommand('official/virtual-input'));
  assert.equal(rows[1].command, 'hearthroom component add official/game-core@1.0.1');
  assert.equal(rows[0].href, 'https://sukisuki.ai/en/games/components/official/virtual-input');
});

test('copy reports a refused clipboard instead of throwing', async () => {
  assert.equal(await copyText('x', { writeText: async () => {} }), true);
  assert.equal(await copyText('x', { writeText: async () => { throw new Error('denied'); } }), false);
  assert.equal(await copyText('x', undefined), false);
});

test('five languages carry the same keys and no price words', () => {
  const keys = Object.keys(HUD_TEXT.en).sort();
  for (const lang of ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko']) assert.deepEqual(Object.keys(HUD_TEXT[lang]).sort(), keys, lang);
  const text = JSON.stringify(HUD_TEXT);
  for (const word of ['積分', '积分', 'credit', '免費', '免费', 'free', '無料', '무료']) assert.ok(!text.includes(word), word);
  assert.equal(hudLocale('ko-KR'), 'ko');
  assert.equal(hudLocale('fr'), 'en');
});
