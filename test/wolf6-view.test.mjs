// The match page is a pure view, so the whole of it can be drawn here: every page of whole
// matches, for every size, board and role, in every language, with every panel open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../components/game-core/src/index.mjs';
import * as T from '../components/multi-context-table/src/index.mjs';
import { makeWolf, current, autoMove, aliveIds, chooseOptions, isWolf, levelsFor, boardOf, nightSteps, SIZES, ROLES } from '../cards/wolf6/rules.mjs';
import { factsOf, beatsOf } from '../cards/wolf6/facts.mjs';
import { startPages, settle, forward, livePage, mayRun, unread } from '../cards/wolf6/pages.mjs';
import { modelOf, LOOKS } from '../cards/wolf6/model.mjs';
import { TEXT } from '../cards/wolf6/text.mjs';
import * as V from '../cards/wolf6/view.mjs';
import { statusOf } from '../cards/wolf6/status.mjs';
import { saveName, readSaveName, lowRoom, LOBBY } from '../cards/wolf6/save-name.mjs';
import { oldSaves } from '../cards/wolf6/old-saves.mjs';

const LANGS = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'];
const LAYOUTS = [{ strip: true }, { side: true, strip: false }, { side: true, desk: true, big: true, strip: false }];
const ok = (r) => { assert.equal(r?.ok, true, JSON.stringify(r?.error)); return r; };
const notes = () => ({ marks: { 1: 'g', 2: 'w', 3: 's', 4: 'k' }, memo: { 2: 'note' }, lines: [], guesses: [], peek: false, showMarks: true, draft: '' });
const uiOf = (s, x = {}) => ({
  sel: null, open: new Set(), pin: 'seat', guess: [], setup: { players: 9, level: 'standard', prefer: 'random', advisor: true }, waited: 12, muted: false, full: false,
  slots: { used: 2, total: 8, unsaved: false, rows: [
    { key: 'hg-s0', current: true, label: saveName({ players: 9, level: 'standard', role: 'seer', seat: 2, day: 1, when: 'd', state: '' }), savedAt: 1766400000000 },
    { key: 'hg-s1', label: LOBBY, savedAt: 1766400000000 }, { key: 'hg-s2', old: true, label: '<b>old</b>', savedAt: null }, { key: 'legacy', legacy: true }] },
  model: () => '', modelName: () => 'Model', lobbyModel: () => '', titles: { wolfKing: 'a', caught: 'b', firstNightCheck: 'c', sixthSense: 'd', goodWin: 'e', fooled: 'f' }, advisorOn: true, canAdvise: true, skipped: [], ...x });

// Fails on what a missing word, value or picture leaves behind in the page.
function sound(html, at) {
  const text = String(html);
  for (const bad of ['undefined', 'NaN', '[object', 'null']) assert.ok(!text.includes(bad), `${at}: ${bad} … ${text.slice(Math.max(0, text.indexOf(bad) - 160), text.indexOf(bad) + 60)}`);
  const key = text.match(/>[^<]*\b(?:read|vote|night|event|error|saves|setup|role|watch|end|menu|dock|pick|common|advisor|records|chain|wait|compose)\.[a-zA-Z]{3,}[^<]*</);
  assert.equal(key, null, `${at}: untranslated ${key?.[0]}`);
  const slot = text.match(/>[^<]*\{[a-zA-Z]+\}[^<]*</);
  assert.equal(slot, null, `${at}: unfilled ${slot?.[0]}`);
}
function draw(s, p, { lang = 'zh-Hant', layout = LAYOUTS[0], night = null, role = false, ui = {}, n = notes() } = {}) {
  const m = modelOf({ s, p, notes: n, ui: uiOf(s, ui), lang, layout, night, role, art: (k) => `url('${k}')`, artUrl: (k) => `${k}.webp` });
  const cur = V.screenOf(m), at = `${lang} ${m.page.v} ${m.page.e?.action?.kind ?? m.page.why ?? ''} n${s.n} ${s.level}`;
  const all = { top: V.topBar(m, cur), h: cur.h, sc: cur.sc?.h ?? '', act: cur.act ?? '', dock: V.dockOf(m, cur).h, next: V.nextOf(m, cur, null).h, zoom: V.zoomOf(m), side: layout.side && !cur.wide ? V.sideOf(m, cur) + V.sideTabs(m, 'seat') : '', table: m.role ? V.tableOf(m) : '' };
  for (const [k, h] of Object.entries(all)) sound(h, `${at} [${k}]`);
  return { m, cur, html: Object.values(all).join('\n'), at };
}

function deal({ players, level, prefer = 'random', seed }) {
  const g = createGame(makeWolf(T), { capabilities: () => ({}) }, { seed });
  ok(g.dispatch('deal', { players, level, prefer, lang: 'zh-Hant' }, { source: 'player' }));
  return g;
}
function aiMove(g, i) {
  const s = g.state, a = current(s), m = autoMove(s), args = { ...m.args };
  if (a.kind === 'speak') { args.speech = `我是${Number(a.seat.slice(5))}號。${s.human.slice(5)}號昨天說「我是預言家，查了三號」，我不信。第${i}句，先聽後面。`; args.suspect = aliveIds(s).find((x) => x !== a.seat) ?? 'none'; }
  if (a.kind === 'run') args.campaign = a.why === 'run' ? (i % 2 ? 'run' : 'stay') : 'stay';
  if (a.kind === 'vote') args.target = i % 5 === 0 ? 'none' : s.step.cands.filter((x) => x !== a.seat)[i % 2] ?? 'none';
  if (a.kind === 'choose' && a.why !== 'direction') args.target = chooseOptions(s, a.seat, a.why)[0] ?? 'none';
  ok(g.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }));
  ok(g.dispatch(m.name, args, { source: 'system' }));
}
function myMove(g, i) {
  const s = g.state, a = current(s), me = s.human, act = (c, x) => ok(g.dispatch(c, x, { source: 'player' }));
  if (a.kind === 'run') return act('run', { join: a.why === 'run' });
  if (a.kind === 'speak') return act('speak', { text: `我先說到這裡${i}。` });
  if (a.kind === 'vote') return act('vote', { target: s.step.cands.find((x) => x !== me) ?? null });
  if (a.kind === 'choose') return act('choose', a.why === 'direction' ? { target: null, dir: 1 } : { target: chooseOptions(s, me, a.why)[0] ?? null });
  const alive = aliveIds(s), step = s.night.step;
  if (step === 'wolves') return act('night_choice', { use: 'kill', target: alive.find((x) => !isWolf(s.secret.roles[x])) });
  if (step === 'seer') return act('night_choice', { use: 'check', target: alive.find((x) => x !== me) });
  return act('night_choice', { use: 'pass', target: null });
}
function match(opts, onPage) {
  const g = deal(opts);
  let p = settle(g.state, startPages());
  for (let i = 0; i < 4000; i++) {
    const s = g.state;
    onPage(s, p, i);
    if (p.at === 'live' && livePage(s, p).kind === 'end') return g;
    const a = current(s), was = p;
    let moved = false;
    if (a && a.seat !== s.human && mayRun(s, p, {})) { aiMove(g, i); moved = true; } else if (a && a.seat === s.human && p.at === 'live') { myMove(g, i); moved = true; }
    p = settle(g.state, p);
    if (p === was && !moved) p = forward(g.state, p);
  }
  assert.fail('the match did not end');
}
const nightOf = (s) => {
  const plan = nightSteps(s.n, s.level), role = s.secret.roles[s.human], step = !aliveIds(s).includes(s.human) ? null : isWolf(role) ? 'wolves' : plan.includes(role) ? role : null;
  return [...plan.map((x) => ({ step: x, own: x === step, over: false })), { step: null, own: false, over: true }];
};

test('every page of whole matches draws, for each size, board and role', () => {
  const seen = new Set();
  for (const players of SIZES) for (const level of levelsFor(players)) for (const prefer of ROLES.filter((r) => boardOf(players, level)[r])) {
    match({ players, level, prefer, seed: `v-${players}-${level}-${prefer}` }, (s, p, i) => {
      const lang = LANGS[i % 5], layout = LAYOUTS[i % 3];
      const dark = s.phase === 'night' && p.at === 'live' && unread(s, p) === 0;
      const { m } = draw(s, p, { lang, layout });
      seen.add(m.page.v + ':' + (m.page.e?.action?.kind ?? m.page.why ?? ''));
      if (dark) for (const night of nightOf(s)) draw(s, p, { lang, layout, night });
    });
  }
  for (const want of ['read', 'dawn', 'result', 'vote', 'night', 'end', 'compose']) assert.ok([...seen].some((x) => x.startsWith(want + ':')), `${want} never drawn: ${[...seen]}`);
});

test('every panel and the page before the deal draw in every language', () => {
  for (const lang of LANGS) {
    const lobby = createGame(makeWolf(T), { capabilities: () => ({}) }, { seed: 'l' });
    for (const layout of LAYOUTS) for (const players of SIZES) for (const level of levelsFor(players)) draw(lobby.state, startPages(), { lang, layout, ui: { setup: { players, level, prefer: 'random', advisor: true }, updated: true } });
    let n = 0;
    match({ players: 12, level: 'advanced', prefer: 'wolfking', seed: 'panels' }, (s, p) => {
      if (n++ % 9) return;
      const { m, cur } = draw(s, p, { lang });
      const speech = m.rows.find((r) => r.x)?.i;
      const sheets = [{ k: 'seat', n: 3 }, { k: 'seat', n: m.me }, { k: 'rec' }, { k: 'menu' }, { k: 'adv' }, { k: 'saves' }, { k: 'saves', del: true }, { k: 'saves', del: true, ask: 'hg-s1' }, { k: 'saves', load: 'hg-s1' }, { k: 'models' }, { k: 'skip' }, ...(speech !== undefined ? [{ k: 'src', i: speech }] : [])];
      for (const sheet of sheets) sound(V.panelOf(m, sheet), `${lang} panel ${JSON.stringify(sheet)}`);
      for (const rtab of ['t', 's', 'v', 'l', 'w']) { m.ui.rtab = rtab; sound(V.panelOf(m, { k: 'rec' }), `${lang} records ${rtab}`); }
      assert.ok(!V.panelOf(m, { k: 'saves' }).includes('<b>old</b>'), 'a save name is text, never markup');
      for (const st of ['running', 'needs_reconcile', 'locked', 'rate_limited', 'failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported']) for (const night of [false, true]) for (const paused of [false, true]) {
        const b = statusOf({ turn: { status: st, charge: 'unknown', canRetry: true, canSwitchModel: true, canRecheck: true, retryAfterSec: 9, error: { key: 'x', code: 'X-1', step: 'vote_ai_3' } }, seat: night ? 0 : 3, night, paused, waited: 130, idle: 0 }, m.w);
        if (b) sound(V.barOf(b, m, { beside: Boolean(cur.nx), open: true }), `${lang} bar ${st}`);
      }
    });
  }
});

test('the page never tells what the player has not been told', () => {
  for (const [players, level, prefer] of [[12, 'advanced', 'villager'], [9, 'standard', 'seer'], [10, 'standard', 'wolf']]) {
    match({ players, level, prefer, seed: `hide-${players}` }, (s, p) => {
      if (s.phase === 'end') return;
      const { m, html, at } = draw(s, p);
      const f = factsOf(s, p.seen, {});
      for (const id of s.seats) {
        const k = s.seats.indexOf(id) + 1;
        const told = m.known?.[k] ?? null;
        if (told && id !== s.human && !isWolf(s.secret.roles[s.human])) assert.ok(f.known?.[id] ?? f.checks ?? true, at);
      }
      // A death waits for the page that announces it.
      for (const d of s.deaths) if (!beatsOf(s).some((e) => e.seq <= p.seen && e.action?.meta && JSON.stringify(e.action).includes(d.seat ?? d.id))) assert.equal(m.dead(s.seats.indexOf(d.seat ?? d.id) + 1) || null, null, `${at}: ${d.seat ?? d.id} shown dead early`);
      if (s.phase === 'night' && p.at === 'live' && unread(s, p) === 0) {
        // At night the page is the same whichever seat the engine is waiting for.
        const views = nightOf(s).filter((x) => !x.own && !x.over).map((night) => draw(s, p, { night }).html);
        const other = { ...s, night: { ...s.night, step: nightSteps(s.n, s.level).at(-1) } };
        const again = nightOf(s).filter((x) => !x.own && !x.over).map((night) => draw(other, p, { night }).html);
        if (views.length) assert.deepEqual(again, views, at);
      }
      assert.ok(!html.includes('secret'), at);
    });
  }
});

test('texts: the same keys and the same blanks in every language', () => {
  const keys = Object.keys(TEXT['zh-Hant']).sort(), blanks = (x) => (String(x).match(/\{\w+\}/g) ?? []).sort().join();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(TEXT[lang]).sort(), keys, lang);
    for (const k of keys) { assert.ok(String(TEXT[lang][k]).trim(), `${lang} ${k} is empty`); assert.equal(blanks(TEXT[lang][k]), blanks(TEXT['zh-Hant'][k]), `${lang} ${k}`); }
  }
  const src = ['view', 'view-parts', 'model', 'status', 'app', 'save-name'].map((f) => readFileSync(new URL(`../cards/wolf6/${f}.mjs`, import.meta.url), 'utf8')).join('\n');
  const used = [...src.matchAll(/\b(?:w|h)\('([a-z]+\.[A-Za-z0-9]+)'/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(used)].filter((k) => !keys.includes(k)), []);
});

test('each persona has the portrait drawn for it', () => {
  const meta = JSON.parse(readFileSync(new URL('../cards/wolf6/art/portraits-meta.json', import.meta.url), 'utf8'));
  for (const [persona, [key]] of Object.entries(LOOKS)) assert.ok(JSON.stringify(meta).includes(key.replace(/^char-/, '')), persona);
});

test('save names carry what the player had read and nothing else', () => {
  const x = { players: 12, level: 'advanced', role: 'wolf', seat: 4, day: 2, when: 'n', state: 'o' };
  const got = readSaveName(saveName(x));
  for (const [k, v] of Object.entries(x)) assert.equal(String(got[k]), String(v), k);
  for (const bad of ['', 'Save 1', 'wf1|', 'wf1|99|x|y', null, undefined, LOBBY]) assert.equal(readSaveName(bad) ?? null, null, String(bad));
  assert.equal(lowRoom([{ key: 'a', bytes: 1000 }], 'a', 1_000_000), false);
  assert.equal(lowRoom([{ key: 'a', bytes: 950_000 }], 'b', 1_000_000), true);
});

test('saves of the version before are listed apart and leave this version\'s alone', () => {
  const rows = { 'hg-s0': { h: { game: 'wolf-table', label: '9 seats', savedAt: 5, conversation: 'c1' }, z: 'x' }, 'hg-s1': { h: { game: 'new', label: 'n' } }, 'hg-s9': 'broken', 'hg-live': {}, other: {} };
  const save = { keys: () => Object.keys(rows), get: (k) => rows[k] };
  assert.deepEqual(oldSaves(save, 'new').map((r) => [r.key, r.label, r.savedAt]), [['hg-s0', '9 seats', 5], ['hg-s9', '', null]]);
  assert.deepEqual(oldSaves({ keys() { throw new Error('off'); } }, 'new'), []);
  assert.deepEqual(oldSaves(undefined, 'new'), []);
});
