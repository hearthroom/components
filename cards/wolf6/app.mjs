// Six-seat werewolf: the page around the rules. A round table that never goes away, a log of
// what the player may see, and one action area. The page holds the whole state, so it draws
// only what the player's own seat may see: other seats' roles, picks and private lines stay
// off screen until the end. At night no seat ever looks busy; the table centre runs three
// fixed lines at a fixed pace, whoever is alive and however long the AI takes.
// AI turns go through one async seam, aiTurn(): the only place that changes when the AI turn is wired.
import { makeWolf, SEATS, HUMAN, ROLES, current, autoMove, humanTitle, bestThought } from './rules.mjs';
import { WOLF_UI, wolfLocale, fill } from './copy.mjs';
import css from './style.mjs';

const COMPONENTS = [
  { id: 'official/game-core', key: 'game-core' },
  { id: 'community/game-barrier', key: 'game-barrier' },
  { id: 'official/multi-context-table', key: 'multi-context-table' },
  { id: 'community/game-hud-kit', key: 'game-hud-kit' },
  { id: 'community/virtual-input', key: 'virtual-input' },
];
const NAMES = {
  'zh-Hant': { 'game-core': '遊戲核心', 'game-barrier': '遊戲防護層', 'multi-context-table': '多 AI 牌桌', 'game-hud-kit': '遊戲頂欄工具組', 'virtual-input': '虛擬輸入' },
  'zh-Hans': { 'game-core': '游戏核心', 'game-barrier': '游戏防护层', 'multi-context-table': '多 AI 牌桌', 'game-hud-kit': '游戏顶栏工具组', 'virtual-input': '虚拟输入' },
  en: { 'game-core': 'Game core', 'game-barrier': 'Game barrier', 'multi-context-table': 'Multi-AI table', 'game-hud-kit': 'Game HUD kit', 'virtual-input': 'Virtual input' },
  ja: { 'game-core': 'ゲームコア', 'game-barrier': 'ゲームバリア', 'multi-context-table': 'マルチ AI テーブル', 'game-hud-kit': 'ゲーム HUD キット', 'virtual-input': 'バーチャル入力' },
  ko: { 'game-core': '게임 코어', 'game-barrier': '게임 배리어', 'multi-context-table': '멀티 AI 테이블', 'game-hud-kit': '게임 HUD 키트', 'virtual-input': '가상 입력' },
};
const ROLE_KEY = { wolf: 'roleWolf', seer: 'roleSeer', witch: 'roleWitch', villager: 'roleVillager' };
const ABILITY_KEY = { wolf: 'abilityWolf', seer: 'abilitySeer', witch: 'abilityWitch', villager: 'abilityVillager' };
const TITLE_KEY = { wolfKing: 'titleWolfKing', caught: 'titleCaught', firstNightCheck: 'titleFirstNightCheck', sixthSense: 'titleSixthSense', goodWin: 'titleGoodWin', fooled: 'titleFooled' };
const CAST = ['castWolves', 'castSeer', 'castWitch'];
const NIGHT_STEPS = ['wolves', 'seer', 'witch'];
const TAGS = [null, 'doubt', 'wolf', 'good'];
const TAG_KEY = { doubt: 'tagDoubt', wolf: 'tagWolf', good: 'tagGood' };
const CAST_MS = 2000, SLOW_MS = 20000, DAWN_MS = 1200, ARROW_MS = 2000, PAUSE_MS = 600, CPS = 35;
const NOTES_KEY = 'wolf6:notes';
const SVGNS = 'http://www.w3.org/2000/svg';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const button = (cls, text, fn) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
};
const svg = (inner, box = 20) => {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', `0 0 ${box} ${box}`);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = inner;
  return s;
};
const PAW = '<circle cx="5" cy="8" r="2"/><circle cx="8.5" cy="4.5" r="2"/><circle cx="11.5" cy="4.5" r="2"/><circle cx="15" cy="8" r="2"/><path d="M10 9c3 0 5 3.5 5 5.5S13 17 10 17s-5-.5-5-2.5S7 9 10 9z"/>';
const TAG_ICON = { null: '<path d="M10 5v10M5 10h10" stroke="currentColor" stroke-width="2" fill="none"/>', doubt: '<text x="10" y="15" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">?</text>', wolf: PAW, good: '<path d="M5 10.5l3.2 3.2L15 7" stroke="currentColor" stroke-width="2.2" fill="none"/>' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function play(sdk, manifest) {
  const lang = wolfLocale(sdk.user?.get?.()?.locale);
  const t = WOLF_UI[lang];
  const names = NAMES[lang] || NAMES[lang.startsWith('zh') ? 'zh-Hant' : 'en'];
  sdk.stage.open('full');

  // ---- the frame
  const root = el('div', 'hr-card-wolf');
  root.lang = lang;
  const main = el('div', 'hr-wf-main');
  const loading = el('div', 'hr-wf-loading', '…');
  const steps = el('ol', 'hr-wf-steps');
  const board = el('div', 'hr-wf-board');
  const table = el('section', 'hr-wf-table');
  const centre = el('div', 'hr-wf-centre');
  centre.setAttribute('aria-live', 'polite');
  const arrows = document.createElementNS(SVGNS, 'svg');
  arrows.setAttribute('class', 'hr-wf-arrows');
  arrows.setAttribute('aria-hidden', 'true');
  const seatEls = {};
  for (const id of SEATS) seatEls[id] = el('div', `hr-wf-seat p${SEATS.indexOf(id) + 1}`);
  table.append(arrows, centre, ...SEATS.map((id) => seatEls[id]));
  const logBox = el('section', 'hr-wf-logbox');
  const logList = el('ol', 'hr-wf-log');
  logList.setAttribute('aria-live', 'polite');
  const logHead = el('h3', 'hr-wf-loghead');
  logBox.append(logHead, logList);
  board.append(table, logBox);
  const ops = el('div', 'hr-wf-ops');
  const intro = el('div', 'hr-wf-intro');
  const shade = el('div', 'hr-wf-shade');
  shade.addEventListener('click', (e) => { if (e.target === shade) closePeek(); });
  main.append(loading, steps, board, ops, intro, shade);
  for (const n of [steps, board, ops, intro]) n.hidden = true;
  shade.hidden = true;
  root.append(el('style', '', css), main);
  sdk.stage.el().replaceChildren(root);

  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }, { createVirtualInput }, { createGameHud }, T] =
    await Promise.all(['core', 'barrier', 'virtual-input', 'game-hud-kit', 'multi-context-table'].map(load));
  const def = makeWolf(T);
  const seed = () => 'wolf6:' + Date.now();
  const game = core.createGame(def, sdk, { assetManifest: manifest, seed: seed() });

  // ---- view state that is not game state
  const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let stage = 'back';           // back | role | night | dawn | day | vote | reveal | end
  let prefer = 'random', pickerOpen = false;
  let target = null, poisoning = false, seerAck = false;
  let cast = 0, castAt = 0, nightAt = 0, nightDay = 0;
  let aliveView = null;         // seat ids alive as the player last saw them, while a result is held back
  let voteDay = 0, revealAt = 0, revealDone = false;
  let shownSeq = 0, typing = null, pauseUntil = 0, dawnAt = 0;
  let notes = { runId: null, tags: {}, suspect: null, draft: '' };
  let busy = false, booted = false, gen = 0, dirty = true, dirtyLog = false, peekSeat = null, settingsOpen = false;
  let bubble = null, bubbleAt = 0; // the seat whose persona line is open, closed after 5 s
  let hud = null;

  const s0 = () => game.state;
  const roleOf = (id) => s0().secret.roles[id];
  const myRole = () => roleOf(HUMAN);
  const seatOf = (id) => s0().table.seats.find((x) => x.seatId === id);
  const name = (id) => (id === HUMAN ? t.you : fill(t.seatNo, { n: SEATS.indexOf(id) + 1 }));
  const persona = (id) => t.personas[s0().cast?.[id]] || null;
  // How the page calls a seat in running text: the persona's name, or the seat number before a deal.
  const who = (id) => (id === HUMAN ? t.you : persona(id)?.[0] || name(id));
  const roleName = (r) => t[ROLE_KEY[r]];
  const aliveNow = (id) => !!seatOf(id)?.alive;
  const aliveShown = (id) => (aliveView ? aliveView.includes(id) : aliveNow(id));
  const iAmAlive = () => aliveNow(HUMAN);
  const myChannels = () => seatOf(HUMAN)?.channels || ['public'];
  const mark = () => { dirty = true; };
  // The hook point for sound and effects: card:flip, night:start, dawn:safe, dawn:death,
  // vote:placed, vote:reveal, match:end. Silent until the shared sound components ship.
  const juice = (name) => { void name; };

  // ---- the player's own notes: tags, top suspect and draft. Kept on this device only, per match;
  // they never go into the game state or any AI input.
  function loadNotes() {
    const runId = s0().table.runId;
    if (notes.runId === runId) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(NOTES_KEY)); } catch { /* private mode */ }
    notes = saved?.runId === runId ? { tags: {}, suspect: null, draft: '', ...saved } : { runId, tags: {}, suspect: null, draft: '' };
  }
  const saveNotes = () => { try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch { /* private mode */ } };

  // ---- what the player may see in the record
  const visible = (e) => e.channel === 'public' || myChannels().includes(e.channel);
  function logLine(e) {
    const k = e.action?.kind;
    if (e.kind === 'pass' && e.action?.kind === 'auto') return { text: fill(t.fallbackPass, { seat: name(e.speaker) }), fallback: true };
    if (e.kind === 'speech' || e.kind === 'pass') return { who: e.speaker, text: e.kind === 'pass' ? t.passLine : e.text, speech: true };
    if (e.kind === 'vote' || e.kind === 'thought') return null;
    if (e.kind === 'signal') return { who: e.speaker, text: e.speaker === HUMAN ? t.signalSent : e.text, pack: true };
    if (e.kind === 'pick') return { text: fill(e.speaker === HUMAN ? t.packWantsMe : t.packWants, { who: name(e.speaker), seat: name(e.action.target) }), pack: true };
    if (k === 'dawn') {
      const out = e.action.meta.out.map((n) => name(SEATS[n - 1]));
      return { text: out.length ? fill(t.dawnOut, { list: out.join(t.listSep) }) : t.dawnNone, sys: true };
    }
    if (k === 'exile') {
      const votes = s0().table.events.filter((x) => x.kind === 'vote' && x.round === e.round);
      const list = votes.map((v) => `${SEATS.indexOf(v.speaker) + 1}→${v.target ? SEATS.indexOf(v.target) + 1 : t.abstainShort}`).join(t.listSep);
      const n = votes.filter((v) => v.target === e.action.target).length;
      return { text: (e.action.target ? fill(t.exiled, { seat: name(e.action.target), n }) : t.tie) + ' · ' + fill(t.voteLine, { list }), sys: true };
    }
    if (k === 'check') return { text: fill(t.checkResult, { seat: name(e.target), result: e.action.meta.result === 'wolf' ? t.wolf : t.good }), secret: true };
    if (k === 'victim') return { text: fill(t.victimTonight, { seat: name(e.action.target) }), secret: true };
    if (k === 'attack') return { text: fill(t.packAttack, { seat: name(e.action.target) }), pack: true };
    return null;
  }
  // The next record entry the log may show now: results wait for their moment on the table.
  function nextEntry() {
    const s = s0();
    for (const e of s.table.events) {
      if (e.seq <= shownSeq || !visible(e) || !logLine(e)) continue;
      const k = e.action?.kind;
      if (k === 'dawn' && (stage === 'night' || stage === 'back' || stage === 'role')) return null;
      // Tonight's victim reaches the witch only when the night gets to the witch.
      if (k === 'victim' && stage === 'night' && e.round === nightDay && cast < 2) return null;
      if (k === 'exile' && !(stage === 'reveal' && revealDone)) return null;
      return e;
    }
    return null;
  }
  const pendingSpeech = () => s0().table.events.some((e) => e.seq > shownSeq && (e.kind === 'speech' || e.kind === 'pass') && e.speaker !== HUMAN);

  // ---- AI seats. Each seat answers through its own context; whatever happens, the seat moves:
  // a missing or invalid answer falls back to the seat's rule-book move.
  // When the platform cannot tell whether a seat's answer arrived, the table waits for the
  // player to check rather than guess; a guess could play the same seat twice.
  const live = () => game.capabilities.contexts && game.capabilities.saves;
  let unsure = false;
  let rechecking = false;
  let fellBack = null;
  async function aiTurn(a) {
    const my = gen;
    if (s0().table.activeSeat !== a.seat && !game.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' }).ok) return;
    if (live()) {
      try {
        const r = await game.turn.run([T.attachTable(s0().table).buildTurnStep(a.seat, { step: `${a.kind}_${a.seat}` })]);
        if (r?.rows?.some((row) => row.status === 'fallback' || row.status === 'failed')) fellBack = { seat: a.seat, at: Date.now() };
      } catch (e) {
        console.warn('AI seat turn did not run', e?.message || e);
      }
      if (game.turn.pending()) { unsure = true; return; }
    } else await wait(a.kind === 'vote' ? 500 : 300);
    if (my !== gen) return;
    if (s0().table.activeSeat === a.seat) {
      const m = autoMove(s0());
      if (m) {
        game.dispatch(m.name, m.args, { source: 'system' });
        if (live()) fellBack = { seat: a.seat, at: Date.now() };
      }
    }
  }
  async function recheck() {
    if (rechecking) return;
    rechecking = true;
    mark();
    try {
      await game.turn.resume({ manual: true }).catch((e) => console.warn('AI seat check did not finish', e?.message || e));
      unsure = !!game.turn.pending();
    } finally {
      rechecking = false;
      mark();
    }
  }
  async function drive() {
    if (busy || blocked()) return;
    const s = s0();
    const a = current(s);
    if (!a || a.seat === HUMAN) return;
    const ok = (a.kind === 'night' && stage === 'night')
      || (a.kind === 'speak' && stage === 'day' && !queuedSpeech())
      || (a.kind === 'vote' && stage === 'vote');
    if (!ok) return;
    busy = true;
    try { await aiTurn(a); } finally { busy = false; mark(); }
  }
  // While one answer is being typed, the next seat's request goes out: never two ahead.
  const queuedSpeech = () => s0().table.events.some((e) => e.seq > Math.max(shownSeq, typing?.seq ?? 0) && (e.kind === 'speech' || e.kind === 'pass') && e.speaker !== HUMAN);
  const blocked = () => !booted || !!hud?.drawerOpen || settingsOpen || barrier.blocked || !shade.hidden || !!game.locked || unsure;

  // ---- the clock: casting lines, typing, pauses and the hand-offs between stages
  function tick() {
    const now = Date.now();
    const s = s0();
    if (stage === 'night') {
      const at = s.phase === 'night' && s.day === nightDay ? NIGHT_STEPS.indexOf(s.night.step) : 3;
      const humanHere = at === cast && current(s)?.seat === HUMAN;
      const seerHold = cast === 1 && myRole() === 'seer' && iAmAlive() && checkedTonight() && !seerAck;
      if (now - castAt >= CAST_MS && at > cast && !humanHere && !seerHold && cast < 2) { cast++; castAt = now; mark(); }
      else if (cast === 2 && at > 2 && now - castAt >= CAST_MS) startDawn();
      else if (now - nightAt > SLOW_MS && cast === 2 && !centre.dataset.slow) { centre.dataset.slow = '1'; mark(); }
    }
    if (stage === 'dawn' && now - dawnAt >= DAWN_MS) {
      if (s.phase === 'end') startEnd(); else { stage = 'day'; mark(); }
    }
    if (typing) {
      typing.at = reduced() ? typing.text.length : typing.at + ((now - typing.last) / 1000) * CPS;
      typing.last = now;
      if (typing.at >= typing.text.length) { shownSeq = typing.seq; typing = null; pauseUntil = now + (reduced() ? 0 : PAUSE_MS); mark(); }
      else dirtyLog = true;
    } else if (now >= pauseUntil) {
      const e = nextEntry();
      if (e) {
        const line = logLine(e);
        if (line.speech && e.speaker !== HUMAN && !reduced()) typing = { seq: e.seq, text: line.text, at: 0, last: now };
        else shownSeq = e.seq;
        mark();
      }
    }
    if (stage === 'day' && !typing && !pendingSpeech() && s.phase !== 'day' && now >= pauseUntil) startVote();
    if (stage === 'vote' && s.phase !== 'vote' && !busy) { stage = 'reveal'; revealAt = now; revealDone = false; juice('vote:reveal'); mark(); }
    if (stage === 'reveal' && !revealDone && now - revealAt >= ARROW_MS) { revealDone = true; mark(); }
    if (stage === 'reveal' && revealDone && s.phase === 'end' && now - revealAt >= ARROW_MS + 1500) startEnd();
    if (bubble && now - bubbleAt > 5000) { bubble = null; mark(); }
    void drive();
    if (dirty) { dirty = dirtyLog = false; paint(); }
    else if (dirtyLog) { dirtyLog = false; paintLog(); }
  }

  function startNight() {
    const s = s0();
    stage = 'night'; cast = 0; castAt = nightAt = Date.now(); nightDay = s.day;
    target = null; poisoning = false; seerAck = false;
    aliveView = s.table.seats.filter((x) => x.alive).map((x) => x.seatId);
    delete centre.dataset.slow;
    juice('night:start');
    mark();
  }
  function startDawn() {
    stage = 'dawn'; dawnAt = Date.now(); aliveView = null; target = null;
    hud.showBanner(fill(t.dayOf, { n: nightDay }));
    juice(s0().deaths.some((d) => d.day === nightDay && d.how === 'night') ? 'dawn:death' : 'dawn:safe');
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function startVote() {
    stage = 'vote'; voteDay = s0().day; target = null;
    aliveView = s0().table.seats.filter((x) => x.alive).map((x) => x.seatId);
    mark();
  }
  function afterReveal() {
    aliveView = null; revealDone = false;
    if (s0().phase === 'end') startEnd(); else startNight();
  }
  function startEnd() {
    stage = 'end'; aliveView = null; target = null;
    juice('match:end');
    void game.save.checkpoint().catch(() => {});
    mark();
  }

  // ---- player moves
  const checkedTonight = () => s0().secret.checks.some((c) => c.night === s0().day);
  function deal() {
    const r = game.dispatch('deal', { prefer, lang }, { source: 'player' });
    if (!r.ok) return;
    juice('card:flip');
    shownSeq = 0; typing = null; aliveView = null;
    notes = { runId: s0().table.runId, tags: {}, suspect: null, draft: '' }; saveNotes();
    input.value = '';
    stage = 'role';
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function act(name, args) {
    const r = game.dispatch(name, args, { source: 'player' });
    if (r.ok) { target = null; poisoning = false; if (name === 'vote') juice('vote:placed'); }
    mark();
    return r.ok;
  }
  function tapSeat(id) {
    const s = s0();
    if (id === HUMAN && stage !== 'back' && stage !== 'role') { openMine(); return; }
    if (!aliveShown(id)) return;
    const a = current(s);
    const mine = a?.seat === HUMAN;
    if (stage === 'night') {
      if (myRole() === 'villager' || !iAmAlive()) {
        if (id === HUMAN) return;
        notes.suspect = notes.suspect === id ? null : id; saveNotes(); mark(); return;
      }
      // The page can still show the night while the rules have moved to the day: act only on
      // this night's step, and only when the night has reached it on screen.
      const step = s.phase === 'night' && s.day === nightDay ? s.night.step : null;
      if (!mine || a.kind !== 'night' || !step || NIGHT_STEPS.indexOf(step) !== cast || id === HUMAN) return;
      if (step === 'wolves' && roleOf(id) !== 'wolf') { target = id; mark(); }
      else if (step === 'seer' && !checkedTonight()) act('night_choice', { use: 'check', target: id });
      else if (step === 'witch' && poisoning) { target = id; mark(); }
      return;
    }
    if (stage === 'vote' && mine && id !== HUMAN) { target = id; mark(); }
  }
  function cycleTag(id) {
    const i = TAGS.indexOf(notes.tags[id] ?? null);
    const next = TAGS[(i + 1) % TAGS.length];
    if (next) notes.tags[id] = next; else delete notes.tags[id];
    saveNotes(); mark();
  }
  function sendSpeech() {
    const text = input.value.trim();
    if (!text || !myTurn('speak') || typing || pendingSpeech()) return;
    if (act('speak', { text })) { input.value = ''; notes.draft = ''; saveNotes(); shownSeq = Math.max(...s0().table.events.map((e) => e.seq)); }
  }
  const myTurn = (kind) => { const a = current(s0()); return a?.seat === HUMAN && a.kind === kind; };

  // The one main action for the stage, shared by the main button and the confirm key.
  function primary() {
    const s = s0();
    if (stage === 'back') return { label: t.cardBack, on: true, fn: deal };
    if (stage === 'role') return { label: fill(t.startNight, { n: 1 }), on: true, fn: startNight };
    if (stage === 'night') {
      const step = s.phase === 'night' ? s.night.step : null;
      const here = step && NIGHT_STEPS.indexOf(step) === cast && myTurn('night');
      if (here && step === 'wolves') return { label: target ? fill(t.confirmKill, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('night_choice', { use: 'kill', target }) };
      if (cast === 1 && myRole() === 'seer' && iAmAlive() && checkedTonight() && !seerAck) return { label: t.endNight, on: true, fn: () => { seerAck = true; mark(); } };
      if (here && step === 'seer') return { label: t.tapSeat, on: false, fn: null };
      if (here && step === 'witch' && poisoning) return { label: target ? fill(t.confirmPoison, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('night_choice', { use: 'poison', target }) };
      return null;
    }
    if (stage === 'day' && myTurn('speak') && !typing && !pendingSpeech()) return { label: t.send, on: !!input.value.trim(), fn: sendSpeech };
    if (stage === 'vote' && myTurn('vote')) return { label: target ? fill(t.confirmVote, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('vote', { target }) };
    if (stage === 'reveal' && revealDone && s.phase !== 'end') return { label: fill(t.nextNight, { n: s.day }), on: true, fn: afterReveal };
    if (stage === 'end') return { label: t.again, on: true, fn: () => { prefer = 'random'; stage = 'back'; mark(); } };
    return null;
  }

  // ---- drawing
  const input = el('input', 'hr-wf-input');
  input.type = 'text';
  input.maxLength = 120;
  input.placeholder = t.speakPlaceholder;
  input.setAttribute('aria-label', t.speakPlaceholder);
  input.addEventListener('input', () => { notes.draft = input.value; saveNotes(); count.textContent = `${input.value.length}/120`; mark(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendSpeech(); } });
  const count = el('span', 'hr-wf-count');
  // The field stays in the page between paints, so typing keeps its focus and the phone keyboard.
  const opsTop = el('div', 'hr-wf-opstop');
  const fieldRow = el('div', 'hr-wf-field');
  const opsBottom = el('div', 'hr-wf-opsbottom');
  fieldRow.append(input, count);
  ops.append(opsTop, fieldRow, opsBottom);

  function paintSteps() {
    const order = ['night', 'dawn', 'day', 'vote'];
    const atStage = { night: 0, dawn: 1, day: 2, vote: 3, reveal: 3, end: 4 }[stage] ?? -1;
    steps.replaceChildren(...order.map((k, i) => {
      const li = el('li', i < atStage ? 'done' : i === atStage ? 'now' : '', t[{ night: 'stepNight', dawn: 'stepDawn', day: 'stepSpeak', vote: 'stepVote' }[k]]);
      if (i === atStage) li.setAttribute('aria-current', 'step');
      return li;
    }));
  }

  function seatStatus(id) {
    const s = s0();
    if (stage === 'end') return { text: roleName(roleOf(id)), cls: 'role' + (roleOf(id) === 'wolf' ? ' wolf' : '') + (aliveShown(id) ? '' : ' gone') };
    if (!aliveShown(id)) {
      const d = s.deaths.find((x) => x.seat === id);
      return { text: d ? fill(d.how === 'vote' ? t.outDay : t.outNight, { n: d.day }) : '', cls: 'out' };
    }
    if (stage === 'reveal') {
      const n = s.table.events.filter((e) => e.kind === 'vote' && e.round === voteDay && e.target === id).length;
      return n ? { text: fill(n === 1 ? t.voteCountOne : t.voteCount, { n }), cls: 'tally' } : { text: '', cls: '' };
    }
    if (typing && s.table.events.find((e) => e.seq === typing.seq)?.speaker === id) return { text: t.speakingNow, cls: 'speaking' };
    const a = current(s);
    if (stage === 'day' && a?.kind === 'speak' && a.seat === id) {
      if (id === HUMAN && !typing && !pendingSpeech()) return { text: t.speakingNow, cls: 'speaking' };
      if (id !== HUMAN) return { text: t.preparing, cls: 'next' };
    }
    if (stage === 'vote' && s.voted.includes(id)) return { text: t.voted, cls: 'voted' };
    if (notes.suspect === id) return { text: t.tagSuspect, cls: 'suspect' };
    return { text: '', cls: '' };
  }

  function paintSeats() {
    const s = s0();
    const stamps = {};
    if (myRole() === 'seer') for (const c of s.secret.checks) stamps[c.target] = c.wolf;
    const witchSees = stage === 'night' && cast === 2 && myTurn('night') && s.night?.step === 'witch' && s.secret.potions.save ? s.secret.kill : null;
    for (const id of SEATS) {
      const box = seatEls[id];
      const alive = aliveShown(id);
      const st = seatStatus(id);
      box.className = `hr-wf-seat p${SEATS.indexOf(id) + 1}` + (id === HUMAN ? ' me' : '') + (alive ? '' : ' out') + (target === id ? ' target' : '') + (witchSees === id ? ' victim' : '') + (st.cls ? ' ' + st.cls : '');
      const p = persona(id);
      const av = button('hr-wf-avatar', id === HUMAN ? t.you : p ? [...p[0]][0] : String(SEATS.indexOf(id) + 1), () => tapSeat(id));
      av.dataset.fk = 'av-' + id;
      av.setAttribute('aria-label', [name(id), p?.[0], st.text, notes.tags[id] ? t[TAG_KEY[notes.tags[id]]] : ''].filter(Boolean).join('，'));
      const parts = [av];
      if (id !== HUMAN) parts.push(el('span', 'hr-wf-no', String(SEATS.indexOf(id) + 1)));
      if (id !== HUMAN && myRole() === 'wolf' && roleOf(id) === 'wolf' && stage !== 'back') {
        const m = el('span', 'hr-wf-mate'); m.title = t.teammate; m.append(svg(PAW)); parts.push(m);
      }
      if (id in stamps) parts.push(el('span', 'hr-wf-stamp' + (stamps[id] ? ' wolf' : ''), stamps[id] ? t.wolf : t.good));
      if (id !== HUMAN && alive && stage !== 'back' && stage !== 'end') {
        const tag = notes.tags[id] ?? null;
        const chip = button('hr-wf-tag' + (tag ? ' on ' + tag : ''), '', () => cycleTag(id));
        chip.dataset.fk = 'tag-' + id;
        chip.append(svg(TAG_ICON[tag]));
        chip.setAttribute('aria-label', `${name(id)}：${tag ? t[TAG_KEY[tag]] : t.tagEmpty}`);
        parts.push(chip);
      }
      let nameRow;
      if (id !== HUMAN && p) {
        nameRow = button('hr-wf-name', p[0], () => { bubble = bubble === id ? null : id; bubbleAt = Date.now(); mark(); });
        nameRow.dataset.fk = 'name-' + id;
        nameRow.setAttribute('aria-expanded', String(bubble === id));
      } else nameRow = el('span', 'hr-wf-name', who(id));
      parts.push(nameRow, el('span', 'hr-wf-status', st.text));
      if (bubble === id && p) {
        const b = el('span', 'hr-wf-bubble', p[1]);
        b.setAttribute('role', 'note');
        parts.push(b);
      }
      box.replaceChildren(...parts);
    }
  }

  function paintCentre() {
    const s = s0();
    let text = '';
    if (stage === 'night') text = centre.dataset.slow ? t.castSlow : t[CAST[cast]];
    else if (stage === 'dawn') text = fill(t.dayOf, { n: nightDay });
    else if (stage === 'day') text = fill(t.dayOf, { n: s.day });
    else if (stage === 'vote') text = myTurn('vote') ? t.voteOpen : fill(t.votedCount, { n: s.voted.length, total: s.vote?.order.length ?? 0, left: (s.vote?.order.length ?? 0) - s.voted.length });
    else if (stage === 'reveal') text = revealDone ? exileText(s) : '…';
    else if (stage === 'end') text = s.winner === 'good' ? t.goodWins : t.wolfWins;
    const head = stage === 'night' ? fill(t.nightOf, { n: nightDay }) : '';
    centre.replaceChildren(...(head ? [el('b', '', head)] : []), el('span', '', text));
  }
  function exileText(s) {
    const e = [...s.table.events].reverse().find((x) => x.action?.kind === 'exile' && x.round === voteDay);
    if (!e) return '';
    const n = s.table.events.filter((x) => x.kind === 'vote' && x.round === voteDay && x.target === e.action.target).length;
    return e.action.target ? fill(t.exiled, { seat: name(e.action.target), n }) : t.tie;
  }

  function paintArrows() {
    arrows.replaceChildren();
    if (stage !== 'reveal') return;
    const box = table.getBoundingClientRect();
    if (!box.width) return;
    arrows.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const centreOf = (id) => {
      const r = seatEls[id].querySelector('.hr-wf-avatar')?.getBoundingClientRect();
      return r ? [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, r.width / 2] : null;
    };
    const defs = document.createElementNS(SVGNS, 'defs');
    defs.innerHTML = '<marker id="hr-wf-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>';
    arrows.append(defs);
    for (const v of s0().table.events.filter((e) => e.kind === 'vote' && e.round === voteDay && e.target)) {
      const a = centreOf(v.speaker), b = centreOf(v.target);
      if (!a || !b) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const line = document.createElementNS(SVGNS, 'line');
      line.setAttribute('x1', a[0] + (dx / len) * a[2]); line.setAttribute('y1', a[1] + (dy / len) * a[2]);
      const stop = b[2] + 4 + (dy < 0 ? 24 * (-dy / len) : 0);
      line.setAttribute('x2', b[0] - (dx / len) * stop); line.setAttribute('y2', b[1] - (dy / len) * stop);
      line.setAttribute('class', v.speaker === HUMAN ? 'mine' : '');
      line.setAttribute('marker-end', 'url(#hr-wf-head)');
      arrows.append(line);
    }
  }

  function paintLog() {
    const s = s0();
    const items = [];
    if (stage === 'end') { paintEnd(items); logList.replaceChildren(...items); return; }
    let lastHead = '';
    for (const e of s.table.events) {
      const show = e.seq <= shownSeq || typing?.seq === e.seq;
      if (!show || !visible(e)) continue;
      const line = logLine(e);
      if (!line) continue;
      const head = fill(e.phase === 'night' || e.phase === 'deal' ? t.nightOf : t.dayOf, { n: e.round });
      if (head !== lastHead) { items.push(el('li', 'head', head)); lastHead = head; }
      const li = el('li', line.fallback ? 'fallback' : line.sys ? 'sys' : line.secret ? 'secret' : line.pack ? 'pack' : '');
      if (line.fallback) li.append(el('span', 'hr-wf-fb', t.fallbackBadge));
      else if (line.who) li.append(el('b', '', line.who === HUMAN ? who(line.who) : `${SEATS.indexOf(line.who) + 1} ${who(line.who)}`));
      const text = typing?.seq === e.seq ? line.text.slice(0, Math.floor(typing.at)) : line.text;
      const span = el('span', typing?.seq === e.seq ? 'typing' : '', text);
      li.append(span);
      if (typing?.seq === e.seq) li.addEventListener('click', () => { typing.at = typing.text.length; mark(); });
      items.push(li);
    }
    logList.replaceChildren(...items);
    logBox.scrollTop = logBox.scrollHeight;
    if (board.scrollHeight > board.clientHeight) board.scrollTop = stage === 'vote' ? 0 : board.scrollHeight;
  }

  function paintEnd(items) {
    const s = s0();
    const best = bestThought(s);
    if (best) {
      const card = el('li', 'hr-wf-quote');
      card.append(el('small', '', t.bestLine), el('q', '', best.text.slice(0, 60)), el('cite', '', `${who(best.seat)} · ${roleName(roleOf(best.seat))}`));
      card.append(button('hr-wf-btn hr-wf-peekbtn', `${t.peekAll} ›`, () => openPeek(best.seat)));
      items.push(card);
    } else {
      const card = el('li', 'hr-wf-quote');
      card.append(button('hr-wf-btn hr-wf-peekbtn', `${t.peekAll} ›`, () => openPeek(SEATS[1])));
      items.push(card);
    }
    const title = el('li', 'hr-wf-title');
    title.append(el('small', '', t.yourTitle), el('span', 'hr-wf-chip', t[TITLE_KEY[humanTitle(s, { suspect: notes.suspect })]]));
    items.push(title);
  }

  function paintOps() {
    const s = s0();
    const parts = [];
    let hint = '';
    const chips = [];
    let field = false;
    const extra = [];
    if (stage === 'night') {
      const step = s.phase === 'night' && s.day === nightDay ? s.night.step : null;
      const here = step && NIGHT_STEPS.indexOf(step) === cast && myTurn('night');
      if (!iAmAlive()) hint = t.dead;
      else if (myRole() === 'villager') hint = `${t.villagerNight}。${t.villagerHint}`;
      else if (here && step === 'wolves') {
        const wants = s.table.events.filter((e) => e.kind === 'pick' && e.round === s.day && e.speaker !== HUMAN);
        hint = wants.length ? wants.map((e) => fill(e.speaker === HUMAN ? t.packWantsMe : t.packWants, { who: name(e.speaker), seat: name(e.action.target) })).join('；') : t.pickKill;
        if (!s.table.events.some((e) => e.kind === 'signal' && e.round === s.day)) {
          for (const key of ['lead', 'lowkey']) chips.push(button('hr-wf-chipbtn', t[key === 'lead' ? 'signalLead' : 'signalLowkey'], () => act('signal', { key })));
        }
      } else if (myRole() === 'seer' && cast === 1 && checkedTonight()) {
        const c = s.secret.checks.find((x) => x.night === s.day);
        hint = fill(t.checkResult, { seat: name(c.target), result: c.wolf ? t.wolf : t.good });
      } else if (here && step === 'seer') hint = t.pickCheck;
      else if (here && step === 'witch') {
        const kill = s.secret.kill;
        const pot = s.secret.potions;
        hint = `${kill && pot.save ? fill(t.victimTonight, { seat: name(kill) }) : t.noVictim} · ${fill(t.potionsLeft, { save: pot.save ? t.potionHave : t.potionGone, poison: pot.poison ? t.potionHave : t.potionGone })}`;
        if (poisoning) hint = t.usePoison;
        else {
          const row = el('div', 'hr-wf-row');
          const save = button('hr-wf-btn hr-wf-btn--primary hr-wf-wide', t.useSave, () => act('night_choice', { use: 'save', target: kill }));
          if (!(kill && pot.save)) save.setAttribute('aria-disabled', 'true');
          const poison = button('hr-wf-btn', t.usePoison, () => { if (pot.poison) { poisoning = true; mark(); } });
          if (!pot.poison) poison.setAttribute('aria-disabled', 'true');
          row.append(poison, button('hr-wf-btn', t.noPotion, () => act('night_choice', { use: 'pass', target: null })));
          extra.push(save, row);
        }
      } else hint = t.nightWaitTag;
    } else if (stage === 'day' || stage === 'dawn') {
      if (!iAmAlive()) hint = t.dead;
      else {
        field = true;
        const a = current(s);
        if (stage === 'day' && myTurn('speak') && !typing && !pendingSpeech()) hint = t.yourTurn;
        else {
          const order = s.speak?.order ?? [];
          const left = a?.kind === 'speak' ? order.indexOf(HUMAN) - order.indexOf(a.seat) + (typing ? 1 : 0) : 0;
          hint = left > 0 ? fill(t.waitTurn, { n: left }) : '';
        }
        for (const text of quickLines()) chips.push(button('hr-wf-chipbtn', text, () => { input.value = text.slice(0, 120); notes.draft = input.value; saveNotes(); mark(); input.focus(); }));
      }
      if (typing) extra.push(button('hr-wf-btn hr-wf-btn--link', t.nextSpeaker, () => { typing.at = typing.text.length; mark(); }));
    } else if (stage === 'vote') {
      hint = myTurn('vote') ? t.voteOpen : fill(t.votedCount, { n: s.voted.length, total: s.vote?.order.length ?? 0, left: (s.vote?.order.length ?? 0) - s.voted.length });
      if (myTurn('vote')) extra.push(button('hr-wf-btn', t.abstain, () => act('vote', { target: null })));
    } else if (stage === 'end') {
      const next = ['seer', 'witch', 'wolf'].find((r) => r !== myRole()) || 'seer';
      extra.push(button('hr-wf-btn', fill(t.playAs, { role: roleName(next) }), () => { prefer = next; stage = 'back'; mark(); }));
    }
    if (unsure) {
      hint = t.aiUnsure;
      const b = button('hr-wf-btn hr-wf-btn--primary hr-wf-wide', t.aiRecheck, recheck);
      if (rechecking) b.setAttribute('aria-disabled', 'true');
      extra.unshift(b);
    } else if (fellBack && Date.now() - fellBack.at < 5000 && stage !== 'end') hint = fill(t.aiFallback, { seat: name(fellBack.seat) });
    if (hint) parts.push(el('p', 'hr-wf-hint', hint));
    if (chips.length) { const row = el('div', 'hr-wf-chips'); row.append(...chips); parts.push(row); }
    opsTop.replaceChildren(...parts);
    fieldRow.hidden = !field;
    if (field) {
      if (document.activeElement !== input && input.value !== (notes.draft || '')) input.value = notes.draft || '';
      count.textContent = `${input.value.length}/120`;
    }
    const p = primary();
    const actions = el('div', 'hr-wf-actions');
    actions.append(...extra);
    if (p && stage !== 'back' && stage !== 'role') {
      const b = button('hr-wf-btn hr-wf-btn--primary hr-wf-main-btn', p.label, () => { if (p.on) p.fn(); });
      b.dataset.fk = 'main';
      if (!p.on) b.setAttribute('aria-disabled', 'true');
      actions.append(b);
    }
    opsBottom.replaceChildren(...(actions.children.length ? [actions] : []));
    ops.classList.toggle('has-field-row', field && !unsure && actions.children.length === 1);
  }

  function quickLines() {
    const s = s0();
    const out = [];
    const wolfTag = SEATS.find((id) => notes.tags[id] === 'wolf' && aliveNow(id));
    const goodTag = SEATS.find((id) => notes.tags[id] === 'good' && aliveNow(id));
    out.push(wolfTag ? fill(t.chipWolf, { seat: name(wolfTag) }) : t.chipPlain1);
    out.push(goodTag ? fill(t.chipGood, { seat: name(goodTag) }) : t.chipPlain2);
    const last = myRole() === 'seer' ? s.secret.checks.at(-1) : null;
    out.push(last ? fill(t.chipSeer, { seat: name(last.target), result: last.wolf ? t.wolf : t.good }) : t.chipPlain3);
    return out;
  }

  function paintIntro() {
    intro.hidden = !(stage === 'back' || stage === 'role');
    if (intro.hidden) { intro.replaceChildren(); return; }
    const card = el('div', 'hr-wf-card' + (stage === 'role' ? ' face' : ''));
    const body = el('div', 'hr-wf-intro__body');
    const stageWrap = el('div', 'hr-wf-intro__stage' + (stage === 'role' ? ' is-role' : ''));
    const info = el('div', 'hr-wf-intro__info');
    const foot = el('div', 'hr-wf-intro__foot');
    if (stage === 'back') {
      card.append(el('span', 'hr-wf-card__q', '?'));
      const flip = button('hr-wf-btn hr-wf-btn--primary hr-wf-main-btn', t.cardBack, deal);
      const pick = button('hr-wf-btn hr-wf-btn--link', fill(t.rolePick, { role: prefer === 'random' ? t.roleRandom : roleName(prefer) }), () => { pickerOpen = !pickerOpen; mark(); });
      pick.setAttribute('aria-expanded', String(pickerOpen));
      info.append(el('p', 'hr-wf-lineup', t.lineup), el('p', 'hr-wf-rule', t.winRule), pick);
      if (pickerOpen) {
        const row = el('div', 'hr-wf-chips');
        for (const r of ['random', ...ROLES]) {
          const b = button('hr-wf-chipbtn' + (prefer === r ? ' on' : ''), r === 'random' ? t.roleRandom : roleName(r), () => { prefer = r; pickerOpen = false; mark(); });
          b.setAttribute('aria-pressed', String(prefer === r));
          row.append(b);
        }
        info.append(row);
      }
      foot.append(flip);
      card.addEventListener('click', deal);
    } else {
      const r = myRole();
      card.append(el('small', '', t.youAre), el('strong', r === 'wolf' ? 'wolf' : '', `【${roleName(r)}】`), el('p', '', t[ABILITY_KEY[r]]), el('p', 'goal', r === 'wolf' ? t.goalWolf : t.goalGood));
      // The player's seat has a persona too, so the AI seats cannot tell who is human.
      const mine = persona(HUMAN);
      if (mine) card.append(el('p', 'youplay', fill(t.youPlay, { name: mine[0] })), el('p', 'goal', mine[1]));
      const list = el('ul', 'hr-wf-cast');
      for (const id of SEATS.slice(1)) {
        const pp = persona(id);
        const li = el('li', '');
        li.append(el('b', '', `${SEATS.indexOf(id) + 1} ${pp[0]}`), el('span', '', pp[1]));
        list.append(li);
      }
      info.append(el('p', 'hr-wf-castlabel', t.tonightCast), list);
      foot.append(button('hr-wf-btn hr-wf-btn--primary hr-wf-main-btn', fill(t.startNight, { n: 1 }), startNight));
    }
    stageWrap.append(card, info);
    body.append(stageWrap);
    intro.replaceChildren(body, foot);
  }

  function paint() {
    loading.hidden = true;
    steps.hidden = board.hidden = ops.hidden = false;
    root.classList.toggle('is-night', stage === 'night');
    root.dataset.stage = stage;
    if (stage !== 'back') loadNotes();
    const fk = document.activeElement?.dataset?.fk;
    paintSteps();
    logHead.textContent = stage === 'end' ? '' : t.logTitle;
    paintSeats();
    paintCentre();
    paintOps();
    paintLog();
    paintIntro();
    if (fk) root.querySelector(`[data-fk="${fk}"]`)?.focus();
    requestAnimationFrame(() => {
      paintArrows();
      if (stage !== 'end') {
        logBox.scrollTop = logBox.scrollHeight;
        if (board.scrollHeight > board.clientHeight) board.scrollTop = stage === 'vote' ? 0 : board.scrollHeight;
      }
    });
  }

  // ---- "my role": the player's card, the rules and what only they know, any time in a match
  function openMine() {
    peekFrom = document.activeElement;
    const s = s0();
    const r = myRole();
    const box = el('section', 'hr-wf-sheet hr-wf-mine');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t.rulesTitle);
    const body = el('div', 'hr-wf-minebody');
    body.append(el('h2', '', t.rulesTitle), el('strong', r === 'wolf' ? 'wolf' : '', `${t.youAre}【${roleName(r)}】`),
      el('p', '', t[ABILITY_KEY[r]]), el('p', 'goal', r === 'wolf' ? t.goalWolf : t.goalGood), el('p', '', t.lineup), el('p', 'goal', t.winRule));
    if (persona(HUMAN)) body.append(el('p', '', fill(t.youPlay, { name: persona(HUMAN)[0] })), el('p', 'goal', persona(HUMAN)[1]));
    if (r === 'witch') {
      const pot = s.secret.potions;
      body.append(el('p', '', fill(t.potionsLeft, { save: pot.save ? t.potionHave : t.potionGone, poison: pot.poison ? t.potionHave : t.potionGone })));
    }
    if (r === 'seer') for (const c of s.secret.checks) body.append(el('p', '', fill(t.checkResult, { seat: who(c.target), result: c.wolf ? t.wolf : t.good })));
    if (r === 'wolf') body.append(el('p', '', `${t.teammate}：${SEATS.filter((id) => id !== HUMAN && roleOf(id) === 'wolf').map(who).join(t.listSep)}`));
    const close = button('hr-wf-close', '×', closePeek);
    close.setAttribute('aria-label', t.close);
    box.append(close, body);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePeek(); } });
    shade.replaceChildren(box);
    shade.hidden = false;
    close.focus();
  }

  // ---- the minds drawer: each AI seat's private record, opened at the end
  let peekFrom = null;
  function openPeek(seat) {
    peekFrom = document.activeElement;
    peekSeat = seat;
    paintPeek();
    shade.hidden = false;
    shade.querySelector('[role="tab"][aria-selected="true"]')?.focus();
  }
  function closePeek() { shade.hidden = true; peekFrom?.focus?.(); mark(); }
  function paintPeek() {
    const s = s0();
    const box = el('section', 'hr-wf-sheet');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t.peekAll);
    const tabs = el('div', 'hr-wf-tabs'); tabs.setAttribute('role', 'tablist');
    for (const id of SEATS.slice(1)) {
      const b = button('hr-wf-tab', `${who(id)} · ${roleName(roleOf(id))}`, () => { peekSeat = id; paintPeek(); shade.querySelector('[aria-selected="true"]')?.focus(); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(id === peekSeat));
      tabs.append(b);
    }
    const seat = seatOf(peekSeat);
    const list = el('ol', 'hr-wf-peek');
    let lastHead = '';
    for (const e of s.table.events) {
      const mine = e.channel === 'private:' + peekSeat || (e.channel === 'wolves' && seat.channels.includes('wolves'));
      // The pack line and the signals are written for the models; the tab already names the role.
      if (!mine || !e.text || e.action?.kind === 'pack') continue;
      const head = fill(e.phase === 'night' || e.phase === 'deal' ? t.peekNight : t.peekDay, { n: e.round });
      if (head !== lastHead) { list.append(el('li', 'head', head)); lastHead = head; }
      const kind = e.channel === 'wolves' ? t.peekPack : e.kind === 'thought' ? (e.phase === 'vote' ? t.peekVote : t.peekThought) : t.peekIntel;
      const line = e.kind === 'thought' ? e.text : (logLine(e)?.text ?? e.text);
      const li = el('li', '');
      li.append(el('small', '', kind), el('span', '', line));
      list.append(li);
    }
    if (!list.childElementCount) list.append(el('li', 'empty', t.peekEmpty));
    const close = button('hr-wf-close', '×', closePeek);
    close.setAttribute('aria-label', t.close);
    box.append(close, el('h2', 'hr-wf-sheettitle', t.peekAll), tabs, list);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePeek(); } });
    shade.replaceChildren(box);
  }

  // ---- lifecycle
  let clock = null;
  const startClock = () => { if (!clock) clock = setInterval(tick, 50); };
  const stopClock = () => { if (clock) { clearInterval(clock); clock = null; } };
  const mount = async () => { booted = true; startClock(); dirty = dirtyLog = false; paint(); };
  const barrier = createBarrier({
    sdk, game, root, needs: [], mount,
    unmount: () => { booted = false; stopClock(); gen++; },
    onNewGame: () => { game.save.startNew(seed()); stage = 'back'; prefer = 'random'; unsure = false; mark(); },
  });
  sdk.on('dispose', () => { booted = false; stopClock(); barrier.dispose(); });
  const fine = !!globalThis.matchMedia?.('(pointer: fine)').matches;
  hud = createGameHud({
    container: root, barrier, sdk, locale: lang, field: main, title: t.brand,
    buttons: { settings: fine },
    components: COMPONENTS.map(({ id, key }) => ({ id, name: names[key], role: t.compRole[id] })),
    settingsAction: { onClick: () => vi?.openSettings() },
  });
  sdk.on('dispose', () => hud.destroy());

  const ACTIONS = {
    confirm: { type: 'button', label: t.actConfirm, keys: ['Enter', 'Space'] },
    abstain: { type: 'button', label: t.actAbstain, keys: ['Digit0'] },
    next: { type: 'button', label: t.actNext, keys: ['KeyN'] },
    ...Object.fromEntries(SEATS.map((id, i) => ['seat' + (i + 1), { type: 'button', label: fill(t.actSeat, { n: i + 1 }), keys: ['Digit' + (i + 1)] }])),
  };
  const storage = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const vi = createVirtualInput({ container: main, storageKey: 'wolf6', sdk, storage, showKeyHints: false, actions: ACTIONS });
  sdk.on('dispose', () => vi.destroy());
  vi.on('settings', (e) => { settingsOpen = !!e.open; mark(); });
  vi.on('action', (e) => {
    if (!e.pressed || blocked()) return;
    const typingField = document.activeElement === input;
    if (typingField) return; // the field handles its own Enter
    if (document.activeElement?.tagName === 'BUTTON' && e.action === 'confirm') return; // a focused button takes Enter/Space itself
    if (e.action === 'confirm') { const p = primary(); if (p?.on) p.fn(); return; }
    if (e.action === 'abstain') { if (stage === 'vote' && myTurn('vote')) act('vote', { target: null }); return; }
    if (e.action === 'next') { if (typing) { typing.at = typing.text.length; mark(); } return; }
    if (e.action.startsWith('seat')) tapSeat(SEATS[Number(e.action.slice(4)) - 1]);
  });
  game.on('state:change', (e) => {
    if (e.reason === 'restore') { resume(); return; }
    mark();
  });
  new MutationObserver(() => mark()).observe(main, { attributes: true, attributeFilter: ['inert'] });

  // A restored match picks up at its phase; what was already said is shown in full.
  function resume() {
    const s = s0();
    typing = null; aliveView = null; target = null;
    shownSeq = s.table.events.at(-1)?.seq ?? 0;
    if (s.phase === 'lobby') stage = 'back';
    else if (s.phase === 'night') startNight();
    else if (s.phase === 'day') stage = 'day';
    else if (s.phase === 'vote') startVote();
    else stage = 'end';
    unsure = !!game.turn.pending();
    loadNotes();
    input.value = notes.draft || '';
    mark();
  }

  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (!restored && !barrier.restoreOffered && game.save.startNew(seed()) === false) barrier.offerRestore();
  if (restored) resume();
  await game.turn.resume().catch(() => null);
  unsure = !!game.turn.pending();
  await mount();
  barrier.mounted();
}
