import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, hashState } from '../components/game-core/dist/index.mjs';
import { roulette, seatVars, safeMove, matchTitles, topQuote, RULES, TOOL, STEP } from '../cards/roulette/rules.mjs';

const ok = (r) => (assert.ok(r.ok, r.error), r);
const fresh = (seed = 'roulette') => createGame(roulette, {}, { seed });
const human = (seats = 2) => [{ id: 's1', kind: 'human' }, ...['s2', 's3', 's4'].slice(0, seats - 1).map((id) => ({ id, kind: 'bot', model: 'm-' + id }))];
const move = (shootTarget, quip = '') => ({ shootTarget, quip });
// Play whoever is current with a legal move until fn says stop.
function play(g, stop, pick = (s) => safeMove(s)) {
  for (let i = 0; i < 400 && !stop(g.state); i++) {
    const s = g.state;
    const me = s.seats.find((x) => x.id === s.current);
    const m = pick(s);
    ok(me.kind === 'human' ? g.dispatch('shoot', m) : g.dispatch('take_turn', m, { source: 'model' }));
  }
}

test('dealing seats players and loads a public 2 live, 4 blank first round', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(3) }));
  const s = g.state;
  assert.equal(s.phase, 'turn');
  assert.deepEqual(s.loaded, { live: 2, blank: 4 });
  assert.equal(s.chamber.length, 6);
  assert.equal(s.chamber.filter(Boolean).length, 2);
  assert.ok(s.seats.every((x) => x.hp === RULES.hearts), 'full hearts');
  assert.equal(s.current, 's1');
  assert.equal(s.spectating, false);
});

test('deal refuses two humans, repeats, or a single seat', () => {
  const g = fresh();
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'human' }, { id: 's2', kind: 'human' }] }).ok, false);
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'bot' }, { id: 's1', kind: 'bot' }] }).ok, false);
  assert.equal(g.dispatch('deal', { seats: [{ id: 's1', kind: 'human' }] }).ok, false);
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  assert.equal(g.state.spectating, true, 'no human means watch only');
});

test('a blank on yourself keeps the turn; a live one costs a heart and passes it', () => {
  const g = fresh('self');
  ok(g.dispatch('deal', { seats: human(2) }));
  const first = g.state.chamber[0];
  ok(g.dispatch('shoot', move('self')));
  if (first === 0) {
    assert.equal(g.state.current, 's1');
    assert.equal(g.state.seats[0].stats.selfBlanks, 1);
  } else {
    assert.equal(g.state.current, 's2');
    assert.equal(g.state.seats[0].hp, RULES.hearts - 1);
  }
  assert.equal(g.state.fired.live + g.state.fired.blank, 1);
});

test('shooting another seat always passes the turn', () => {
  const g = fresh('other');
  ok(g.dispatch('deal', { seats: human(3) }));
  const live = g.state.chamber[0] === 1;
  ok(g.dispatch('shoot', move('s2')));
  assert.equal(g.state.current, 's2');
  assert.equal(g.state.seats[1].hp, RULES.hearts - (live ? 1 : 0));
  assert.equal(g.state.seats[0].stats.shotsAtOthers, 1);
});

test('turn ownership: the model cannot move for the player and the player cannot move for a bot', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(2) }));
  assert.equal(g.dispatch('take_turn', move('s2'), { source: 'model' }).ok, false);
  ok(g.dispatch('shoot', move('s2')));
  assert.equal(g.dispatch('shoot', move('s1')).ok, false);
  assert.equal(g.dispatch('take_turn', move('s3'), { source: 'model' }).ok, false, 'no such seat');
});

test('an empty chamber reloads with a public 5 or 6 shell load and no items', () => {
  const g = fresh('reload');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }, { id: 's4', kind: 'bot' }] }));
  play(g, (s) => s.round >= 2 || s.phase === 'result');
  assert.notEqual(g.state.phase, 'result', 'seed reaches the case');
  const s = g.state;
  assert.ok([6, 5].includes(s.loaded.live + s.loaded.blank));
  assert.ok(s.seats.every((x) => !('item' in x)), 'no seat holds an item');
  assert.ok(!('peek' in s));
});

test('a move is a target and a quip only; an item argument is refused', () => {
  const g = fresh('move');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  assert.deepEqual(Object.keys(TOOL.schema.properties).sort(), ['quip', 'shootTarget']);
  assert.equal(g.dispatch('take_turn', { ...move('s3'), useItem: 'none' }, { source: 'model' }).ok, false);
  assert.ok(!('item' in seatVars(g.state, 's2')));
});

// Shoot yourself while the next shell is a blank, otherwise the next seat: blanks in a row on yourself.
const daredevil = (s) => (s.chamber[0] === 0 ? move('self') : safeMove(s));

test('two blanks on yourself in a row raise a combo and keep the best streak', () => {
  const g = fresh('combo');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  const combos = [];
  for (let i = 0; i < 200 && g.state.phase === 'turn'; i++) {
    const r = ok(g.dispatch('take_turn', daredevil(g.state), { source: 'model' }));
    combos.push(...r.events.filter((e) => e.type === 'combo'));
  }
  assert.ok(combos.length, 'seed reaches a streak');
  assert.ok(combos.every((e) => e.streak >= 2));
  for (const x of g.state.seats) {
    const mine = combos.filter((e) => e.by === x.id).map((e) => e.streak);
    if (mine.length) assert.equal(x.stats.bestSelfStreak, Math.max(...mine));
    else assert.ok(x.stats.bestSelfStreak <= 1);
  }
});

test('a blank on yourself at even odds or worse counts as a bold blank', () => {
  const g = fresh('bold');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }, { id: 's4', kind: 'bot' }] }));
  const want = {};
  for (let i = 0; i < 300 && g.state.phase === 'turn'; i++) {
    const s = g.state;
    const live = s.loaded.live - s.fired.live, left = s.chamber.length;
    const m = daredevil(s);
    if (m.shootTarget === 'self' && live * 2 >= left) want[s.current] = (want[s.current] || 0) + 1;
    ok(g.dispatch('take_turn', m, { source: 'model' }));
  }
  assert.ok(Object.keys(want).length, 'seed reaches the case');
  for (const x of g.state.seats) assert.equal(x.stats.boldBlanks, want[x.id] || 0);
});

test('a seat that quipped and went out in the same round is marked', () => {
  const g = fresh('mouth');
  ok(g.dispatch('deal', { seats: [{ id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }, { id: 's4', kind: 'bot' }] }));
  const quipRound = {}, want = {};
  for (let i = 0; i < 300 && g.state.phase === 'turn'; i++) {
    const s = g.state;
    const round = s.round, by = s.current;
    const say = i % 2 === 0;
    const before = Object.fromEntries(s.seats.map((x) => [x.id, x.hp]));
    ok(g.dispatch('take_turn', move(safeMove(s).shootTarget, say ? '來啊' : ''), { source: 'model' }));
    if (say) quipRound[by] = round;
    for (const x of g.state.seats) if (before[x.id] > 0 && x.hp <= 0) want[x.id] = quipRound[x.id] === round;
  }
  assert.ok(Object.values(want).some(Boolean), 'seed reaches the case');
  for (const x of g.state.seats) assert.equal(x.diedAfterQuip, !!want[x.id]);
});

test('every seat gets one result title and the loudest quote prefers a live shot', () => {
  const seat = (id, stats, extra = {}) => ({ id, hp: 0, diedAfterQuip: false, quote: '', quoteLive: false, quoteAt: 0,
    stats: { shotsAtOthers: 0, hitsOnOthers: 0, selfShots: 0, selfBlanks: 0, selfStreak: 0, bestSelfStreak: 0, boldBlanks: 0, ...stats }, ...extra });
  const s = { winner: 's4', seats: [
    seat('s1', { bestSelfStreak: 2, selfShots: 2 }, { diedAfterQuip: true, quote: '看好了', quoteLive: true, quoteAt: 3 }),
    seat('s2', { bestSelfStreak: 3, selfShots: 3 }, { quote: '再來', quoteAt: 9 }),
    seat('s3', { boldBlanks: 1, selfShots: 1 }),
    seat('s4', { hitsOnOthers: 2, shotsAtOthers: 3 }, { hp: 1 }),
  ] };
  assert.deepEqual(matchTitles(s), { s1: 'bigMouth', s2: 'gambler', s3: 'lucky', s4: 'sharpshooter' });
  s.seats[3].stats = { ...s.seats[3].stats, hitsOnOthers: 0 };
  s.seats[2].stats = { ...s.seats[2].stats, boldBlanks: 0 };
  assert.equal(matchTitles(s).s4, 'survivor');
  assert.equal(matchTitles(s).s3, 'steady');
  s.seats[2].stats.selfShots = 0;
  assert.equal(matchTitles(s).s3, 'cautious');
  assert.deepEqual(topQuote(s), { seat: 's1', text: '看好了' });
  s.seats[0].quote = '';
  assert.deepEqual(topQuote(s), { seat: 's2', text: '再來' });
  assert.equal(topQuote({ seats: [seat('s1', {})] }), null);
});

test('seat vars never carry the chamber order', () => {
  const g = fresh('leak');
  ok(g.dispatch('deal', { seats: [{ id: 's1', kind: 'bot' }, { id: 's2', kind: 'bot' }, { id: 's3', kind: 'bot' }] }));
  for (let i = 0; i < 60 && g.state.phase === 'turn'; i++) {
    const s = g.state;
    for (const id of s.seats.map((x) => x.id)) {
      const text = JSON.stringify(seatVars(s, id));
      assert.ok(!text.includes('chamber'), 'no chamber key');
      assert.ok(!/\[(?:[01],)+[01]\]/.test(text), 'no shell sequence');
    }
    ok(g.dispatch('take_turn', safeMove(s), { source: 'model' }));
  }
  for (const step of Object.values(roulette.steps)) assert.equal(step.replay, 'none');
});

test('remaining counts stay correct and the match ends with one seat standing', () => {
  const g = fresh('end');
  ok(g.dispatch('deal', { seats: human(4) }));
  play(g, (s) => {
    if (s.phase === 'turn') {
      assert.equal(s.loaded.live - s.fired.live, s.chamber.filter(Boolean).length);
      assert.equal(s.loaded.blank - s.fired.blank, s.chamber.filter((x) => !x).length);
    }
    return s.phase === 'result';
  });
  const s = g.state;
  assert.equal(s.phase, 'result');
  assert.equal(s.seats.filter((x) => x.hp > 0).length, 1);
  assert.equal(s.winner, s.seats.find((x) => x.hp > 0).id);
  assert.ok(s.seats.every((x) => x.lasted >= 1));
});

test('the fallback is a legal shot for the current AI seat only', () => {
  const g = fresh();
  ok(g.dispatch('deal', { seats: human(3) }));
  assert.equal(roulette.steps[STEP.s2].fallback(g.state), null, 'not s2\'s turn');
  ok(g.dispatch('shoot', move('s2')));
  const f = roulette.steps[STEP.s2].fallback(g.state);
  assert.equal(f.name, TOOL.name);
  ok(g.dispatch(f.name, f.args, { source: 'system' }));
});

test('quips are capped and the replay reaches the same hash', async () => {
  const g = fresh('replay');
  ok(g.dispatch('deal', { seats: human(3) }));
  ok(g.dispatch('shoot', move('s2', '我先開一槍試試看')));
  play(g, (s) => s.phase === 'result', (s) => ({ ...safeMove(s), quip: 'x'.repeat(40) }));
  assert.ok(g.state.seats.every((x) => x.lastQuip.length <= RULES.quipMax));
  // Past the cap the quip is kept and cut with an ellipsis, not refused.
  assert.ok(g.state.seats.some((x) => x.lastQuip.endsWith('…')));
  assert.equal(await hashState(g.replay(g.log())), await hashState(g.state));
  ok(g.dispatch('lobby', {}));
  assert.equal(g.state.phase, 'lobby');
});

test('each round keeps the shells revealed so far, in order', () => {
  const g = fresh('revealed');
  ok(g.dispatch('deal', { seats: human(2) }));
  assert.deepEqual(g.state.revealed, []);
  let round = g.state.round;
  const seen = [];
  play(g, (s) => s.phase !== 'turn' || s.round !== round || seen.length >= 3, (s) => {
    seen.push(s.chamber[0]);
    return safeMove(s);
  });
  if (g.state.round === round) assert.deepEqual(g.state.revealed, seen);
  play(g, (s) => s.phase !== 'turn' || s.round >= 2);
  round = g.state.round;
  assert.ok(g.state.revealed.length <= g.state.loaded.live + g.state.loaded.blank);
  assert.equal(g.state.revealed.filter((x) => x === 1).length, g.state.fired.live);
  assert.equal(g.state.revealed.filter((x) => x === 0).length, g.state.fired.blank);
});

test('what a seat turn really sends matches that seat context input schema, and the card declares its tool', async () => {
  const { readFileSync } = await import('node:fs');
  const { CONTEXT, SEATS, STYLE_PLAY } = await import('../cards/roulette/rules.mjs');
  const card = JSON.parse(readFileSync(new URL('../cards/roulette/card.json', import.meta.url), 'utf8'));
  assert.deepEqual(card.tools, [TOOL]);
  const stored = new Map();
  const sent = [];
  const sdk = {
    capabilities: () => ({ contexts: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: { keys: () => [...stored.keys()], get: (k) => stored.get(k), set: async (k, v) => stored.set(k, v), remove: async (k) => stored.delete(k) },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [], list: async () => ({ entries: [] }), quote: async () => ({ maxCharge: 5 }),
      run: async (id, vars, o) => {
        sent.push({ id, vars, o });
        return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { shootTarget: 'self', quip: '來啊' } } };
      },
    },
  };
  const g = createGame(roulette, sdk, { seed: 'schema' });
  assert.equal(await g.save.startNew('schema'), true);
  ok(g.dispatch('deal', { seats: SEATS.map((id) => ({ id, kind: 'bot', model: 'm', persona: 'p' })), spectating: true }));
  for (let i = 0; i < 4 && g.state.phase === 'turn'; i++) {
    const r = await g.turn.run([{ step: CONTEXT[g.state.current], input: { language: 'zh-Hant', heckle: i ? '快點' : '', style: STYLE_PLAY.gambler } }]);
    assert.equal(r.rows.at(-1).status, 'applied', JSON.stringify(r.rows.at(-1)));
  }
  assert.ok(sent.length >= 2);
  for (const { id, vars, o } of sent) {
    const decl = JSON.parse(readFileSync(new URL(`../cards/roulette/contexts/${id}.json`, import.meta.url), 'utf8'));
    const { properties, required } = decl.input.schema;
    for (const k of Object.keys(vars)) assert.ok(k in properties, `${id} sends ${k}, which its schema does not allow`);
    for (const k of required) assert.ok(k in vars, `${id} requires ${k}, which is not sent`);
    assert.ok(properties.style.enum.includes(vars.style));
    assert.equal(o.tool, TOOL.name);
    assert.ok(decl.tools.includes(o.tool));
  }
});

// Minimal DOM harness to run cards/roulette/app.mjs play() against real game-core.
function makeDomStub() {
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.dataset = {};
      this.style = { setProperty() {} };
      this.hidden = false;
      this.children = [];
      this.listeners = new Map();
      this._text = '';
      this._classes = new Set();
      this.classList = {
        add: (...cs) => cs.forEach((c) => c && this._classes.add(c)),
        remove: (...cs) => cs.forEach((c) => this._classes.delete(c)),
        toggle: (c, force) => {
          const on = force === undefined ? !this._classes.has(c) : !!force;
          if (on) this._classes.add(c); else this._classes.delete(c);
          return on;
        },
        contains: (c) => this._classes.has(c),
      };
    }
    get className() { return [...this._classes].join(' '); }
    set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    get textContent() {
      if (!this.children.length) return this._text;
      return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
    }
    set textContent(v) { this.children = []; this._text = String(v ?? ''); }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; this._text = ''; }
    addEventListener(type, fn) {
      const list = this.listeners.get(type) || [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    click() {
      for (const fn of this.listeners.get('click') || []) fn({ target: this });
    }
    focus() {}
    querySelectorAll(sel) {
      const out = [];
      const match = (n) => {
        if (sel === 'button') return n.tagName === 'BUTTON';
        if (sel === 'small') return n.tagName === 'SMALL';
        if (sel.startsWith('.')) return sel.slice(1).split('.').every((c) => n.classList.contains(c));
        return false;
      };
      const walk = (n) => {
        for (const c of n.children) {
          if (typeof c === 'string') continue;
          if (match(c)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const stageEl = new FakeEl('div');
  const prev = {
    document: globalThis.document,
    location: globalThis.location,
    MutationObserver: globalThis.MutationObserver,
    matchMedia: globalThis.matchMedia,
  };
  globalThis.document = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    activeElement: null,
  };
  globalThis.location = { href: import.meta.url };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.matchMedia = () => ({ matches: false });
  return {
    stageEl,
    restore() { Object.assign(globalThis, prev); },
  };
}

function makeAppManifest() {
  const coreUrl = new URL('../components/game-core/dist/index.mjs', import.meta.url).href;
  const dataMod = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  return {
    version: 1,
    assets: {
      core: { url: coreUrl },
      barrier: {
        url: dataMod(`export function createBarrier({ mount }) {
          return { blocked: false, restoreOffered: false, async whenPlayable() {}, mounted() {}, offerRestore() {}, dispose() {} };
        }`),
      },
      'virtual-input': {
        url: dataMod(`export const keyLabel = (k) => k;
        export function createVirtualInput() {
          return { on() {}, openSettings() {}, destroy() {} };
        }`),
      },
      'game-hud-kit': {
        url: dataMod(`export function createGameHud() {
          return { drawerOpen: false, hideTip() {}, destroy() {} };
        }`),
      },
      'ai-player-roster': {
        url: dataMod(`export function createRoster() {
          return {
            async mount() {}, unmount() {},
            getState() {
              return {
                spectating: false,
                seats: [
                  { seatId: 's1', kind: 'human' },
                  { seatId: 's2', kind: 'bot', modelName: 'Model-2', personaId: 'counter' },
                  { seatId: 's3', kind: 'bot', modelName: 'Model-3', personaId: 'gambler' },
                ],
              };
            },
            setSpectating() {},
          };
        }`),
      },
    },
  };
}

async function waitUntil(pred, timeoutMs = 6000) {
  const end = performance.now() + timeoutMs;
  while (performance.now() < end) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('waitUntil timed out');
}

test('roulette app: valid self-blank keeps turn without false fallback, and slow post-fallback save unlocks player buttons', async () => {
  const dom = makeDomStub();
  const realDateNow = Date.now;
  // Find a deterministic seed (via Date.now) whose chamber starts with [blank, blank, live]
  // so: s1 shoots s2 (blank, passes to s2) -> s2 shoots self (blank, keeps turn!) ->
  // s2 shoots s3 (live, passes to s3) -> s3 interrupted -> fallback shoots s1 -> s1's turn.
  let chosenNow = null;
  for (let probe = 1700000000000; probe < 1700000005000; probe++) {
    const g = fresh('roulette:' + probe);
    ok(g.dispatch('deal', { seats: human(3) }));
    if (g.state.chamber[0] === 0 && g.state.chamber[1] === 0 && g.state.chamber[2] === 1 && g.state.chamber[3] === 1) {
      chosenNow = probe;
      break;
    }
  }
  assert.ok(chosenNow !== null, 'found deterministic test seed');

  const stored = new Map();
  const calls = [];
  const disposeHandlers = [];
  let slowPostFallbackSaveRan = false;
  const sdk = {
    user: { get: () => ({ locale: 'zh-Hant' }) },
    stage: { open() {}, el: () => dom.stageEl, visible: () => true },
    on(ev, fn) { if (ev === 'dispose') disposeHandlers.push(fn); },
    capabilities: () => ({ contexts: true, saves: true }),
    archive: { list: async () => ({ items: [{ id: 'local', isCurrent: true }] }) },
    history: { capabilities: () => ({ available: true }), list: async () => ({ conversationKey: 'local', revision: '1', complete: true, items: [] }) },
    save: {
      keys: () => [...stored.keys()],
      get: (k) => stored.get(k),
      // Simulate real network latency (> FLASH_MS=320ms) when game-core persists completed hg-pending after bot_3 fallback.
      set: async (k, v) => {
        if (k === 'hg-pending' && v?.completed && calls.at(-1)?.id === 'bot_3') {
          slowPostFallbackSaveRan = true;
          await new Promise((r) => setTimeout(r, 420));
        }
        stored.set(k, v);
      },
      remove: async (k) => { stored.delete(k); },
    },
    batch: { open: async () => ({ batchId: 'local' }), close: async () => ({ settled: true }) },
    context: {
      instances: async () => [],
      list: async () => ({ entries: [] }),
      quote: async () => ({ maxCharge: 5 }),
      run: async (id, vars, o) => {
        calls.push({ id, vars, o });
        if (id === 'bot_2') {
          const n = calls.filter((c) => c.id === 'bot_2').length;
          if (n === 1) {
            return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { shootTarget: 'self', quip: '賭自己空包' } } };
          }
          return { status: 'complete', settled: true, charged: 1, toolCall: { valid: true, name: o.tool, args: { shootTarget: 's3', quip: '換你了' } } };
        }
        // bot_3 returns interrupted/output_limit -> triggers game-core fallback (safeMove shoots s1).
        return { status: 'interrupted', reason: 'interrupted', reasonCode: 'output_limit', settled: true, charged: 3, toolCall: null };
      },
    },
  };

  Date.now = () => chosenNow;
  try {
    const { play } = await import('../cards/roulette/app.mjs');
    await play(sdk, makeAppManifest());
    Date.now = realDateNow;
    // Start match from lobby
    const goBtn = dom.stageEl.querySelector('.hr-rl-go');
    assert.ok(goBtn, 'start button rendered');
    goBtn.click();
    // Dismiss Round 1 load card immediately
    await waitUntil(() => dom.stageEl.querySelector('.hr-rl-load') !== null, 2000);
    const shade = dom.stageEl.querySelectorAll('.hr-rl-shade').find((n) => !n.hidden);
    shade.onclick?.();

    // Human (s1) shoots s2 (shell 0 = blank -> turn passes to s2)
    await waitUntil(() => {
      const btn = dom.stageEl.querySelector('.hr-rl-btn.hr-rl-btn--primary');
      return btn && btn.getAttribute('aria-disabled') !== 'true';
    }, 2000);
    dom.stageEl.querySelector('.hr-rl-btn.hr-rl-btn--primary').click();

    // Wait for bot_2's FIRST call (self-blank) to complete.
    await waitUntil(() => calls.some((c) => c.id === 'bot_2'), 3000);
    // Give botMove a tick to finish: it MUST NOT overwrite bubble with fallback or jump straight to bot_3 without calling bot_2 a second time!
    await new Promise((r) => setTimeout(r, 150));
    const bubbleAfterSelfBlank = dom.stageEl.querySelector('.hr-rl-bubble');
    assert.equal(bubbleAfterSelfBlank.classList.contains('fallback'), false,
      `valid self-blank must not trigger fallback banner, got: ${bubbleAfterSelfBlank.textContent}`);

    // Wait for bot_2's SECOND real AI call AND bot_3's interrupted call + 420ms post-fallback save.
    await waitUntil(() => calls.filter((c) => c.id === 'bot_2').length >= 2 && calls.some((c) => c.id === 'bot_3') && slowPostFallbackSaveRan, 8000);
    // After bot_3 fallback + slow save completes, it is s1's turn again: fallback bubble shown AND BOTH shoot buttons unlock!
    await waitUntil(() => {
      const selfBtn = dom.stageEl.querySelector('.hr-rl-btn.self');
      const otherBtn = dom.stageEl.querySelector('.hr-rl-btn.hr-rl-btn--primary');
      return selfBtn && otherBtn &&
        selfBtn.getAttribute('aria-disabled') !== 'true' &&
        otherBtn.getAttribute('aria-disabled') !== 'true';
    }, 5000);
    const bubbleAfterFallback = dom.stageEl.querySelector('.hr-rl-bubble');
    assert.equal(bubbleAfterFallback.classList.contains('fallback'), true,
      `bot_3 interrupted fallback should show fallback banner, got: ${bubbleAfterFallback.textContent}`);
    assert.equal(slowPostFallbackSaveRan, true, '420ms slow post-fallback save.set(hg-pending) must have run');
    const magBefore = dom.stageEl.querySelector('.hr-rl-mag').textContent;
    dom.stageEl.querySelector('.hr-rl-btn.self').click();
    const magAfter = dom.stageEl.querySelector('.hr-rl-mag').textContent;
    assert.notEqual(magAfter, magBefore, 'player shoot button must actually fire after bot fallback');
    const feedItems = dom.stageEl.querySelectorAll('.hr-rl-feed__item');
    assert.ok(feedItems.length >= 4, `roulette feed should keep recent shot lines visible, got ${feedItems.length}`);
  } finally {
    Date.now = realDateNow;
    for (const fn of disposeHandlers) fn();
    dom.restore();
  }
});

test('roulette layout styles use container-type:size, safe-area inset, and no layout media queries or vw/vh', async () => {
  const { default: css } = await import('../cards/roulette/style.mjs');
  assert.match(css, /container:rl-root\/size/);
  assert.match(css, /container:rl-centre\/size/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.doesNotMatch(css, /\d+(?:d|s|l)?v[wh]\b/, 'layout must not use vw/vh viewport units');
  assert.doesNotMatch(css, /@media[^{]*(?:min|max)-(?:width|height)/, 'layout must use @container, not @media width/height');
});

test('nobody aims at a person: every shot is fired at the balloon, in every language, prompt and card text', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const { ROULETTE_UI } = await import('../cards/roulette/copy.mjs');
  const { STYLE_PLAY } = await import('../cards/roulette/rules.mjs');
  const dir = new URL('../cards/roulette/', import.meta.url);
  const read = (f) => readFileSync(new URL(f, dir), 'utf8');
  const texts = [
    ...Object.entries(ROULETTE_UI).flatMap(([lang, t]) => Object.entries(t).filter(([, v]) => typeof v === 'string').map(([k, v]) => [`${lang}.${k}`, v])),
    ...['definition.md', 'welcome.md', 'intro.md', 'card.json'].map((f) => [f, read(f)]),
    ...readdirSync(new URL('contexts/', dir)).map((f) => [f, read('contexts/' + f)]),
    ['TOOL', JSON.stringify(TOOL)], ['STYLE_PLAY', JSON.stringify(STYLE_PLAY)],
  ];
  // Shooting yourself or a person, in the five languages; the gun only ever fires at the balloon.
  const aimed = /朝自己開|朝自己开|朝\s*\{target\}\s*開|朝\s*\{target\}\s*开|朝目標開|朝目标开|朝對手開|朝对手开|對自己開|对自己开|死最快|\bshoot (?:self|yourself|\{target\}|target)|\bat yourself|\bon yourself|\btrigger on\b|自分に撃|自分には撃|\{target\} に撃|相手に撃|자신에게 쏘|자기한텐 안 쏨|에게 쏘기|한테 쏠|너한테 쏴|revolver roulette|fire the next round at yourself/i;
  for (const [where, text] of texts) assert.doesNotMatch(text, aimed, where);
});
