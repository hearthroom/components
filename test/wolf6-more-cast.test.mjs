// "More characters": the way from the setup page to the author's DLC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { makeWolf } from '../cards/wolf6/rules.mjs';
import { readPack, packJustOn } from '../cards/wolf6/packs.mjs';
import { startPages } from '../cards/wolf6/pages.mjs';
import { panelOf } from '../cards/wolf6/view.mjs';
import { fakePack } from './support/wolf6-fake-packs.mjs';
import { draw, sound, LANGS, LAYOUTS } from './support/wolf6-pages-drawn.mjs';

const A = readPack(fakePack('test_a')).pack, B = readPack(fakePack('test_b')).pack;
const lobby = createGame(makeWolf(T), { capabilities: () => ({}) }, { seed: 'l' }).state;

test('the button is there when the author has DLC, with a pack on or without', () => {
  for (const lang of LANGS) for (const layout of LAYOUTS) for (const packs of [[], [A, B]]) {
    const { m, html } = draw(lobby, startPages(), { lang, layout, ui: { packs, more: true } });
    assert.match(html, /data-a="more"/);
    assert.match(html, /data-a="cast" data-k="" aria-pressed="true"/);
    // Nobody to mix with while only the game's own cast is there.
    assert.equal(html.includes('data-k="*"'), packs.length > 0);
    sound(panelOf(m, { k: 'dlc' }), `${lang} list`);
  }
});

test('without DLC, or where the platform does not offer it, the setup page is as it was', () => {
  const page = (ui) => draw(lobby, startPages(), { ui }).html;
  assert.equal(page({ packs: [], more: false }), page({}));
  assert.ok(!page({}).includes('data-a="cast"'));
  assert.ok(!page({ packs: [A], more: false }).includes('data-a="more"'));
});

test('the pack picked after the reload is the one that was not there before it', () => {
  assert.equal(packJustOn([A, B], ['test_a']).id, 'test_b');
  assert.equal(packJustOn([A], []).id, 'test_a');
  // Turned off, unchanged, or a DLC that is no character pack.
  for (const was of [['test_a', 'test_b'], undefined, null, 'test_a']) assert.equal(packJustOn([A, B], was), null);
  assert.equal(packJustOn([], ['test_a']), null);
});
