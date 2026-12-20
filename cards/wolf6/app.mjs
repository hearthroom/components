// Werewolf for 6 to 12 seats: the page around the rules. A round table that never goes away, a
// log of what the player may see, and one action area. The page holds the whole state, so it
// draws only what the player's own seat may see: other seats' roles, picks and private lines
// stay off screen until the end. At night no seat ever looks busy; the table centre runs one
// fixed line per night step at a fixed pace, whoever is alive and however long the AI takes.
// The rules run the day as a queue of steps; the page only paces it: typing, the vote reveal
// and the dawn banner hold the next AI turn until the player has seen what came before.
// AI turns go through one async seam, aiTurn(): the only place that changes when the AI turn is wired.
import { makeWolf, PERSONAS, BOARDS, SIZES, AI_CONTEXTS, ADVISOR, levelsFor, boardOf, nightSteps, hasSheriff, edgeWin, isWolf, current, autoMove, humanTitle, bestThought, chooseOptions, aliveIds, advisorVars, LIMITS, matchKey } from './rules.mjs';
import { WOLF_UI, wolfLocale, fill } from './copy.mjs';
import css from './style.mjs';

const COMPONENTS = [
  { id: 'official/game-core', key: 'game-core' },
  { id: 'community/game-turn-ux', key: 'game-turn-ux' },
  { id: 'community/ai-player-roster', key: 'ai-player-roster' },
  { id: 'community/game-barrier', key: 'game-barrier' },
  { id: 'official/multi-context-table', key: 'multi-context-table' },
  { id: 'community/game-hud-kit', key: 'game-hud-kit' },
  { id: 'community/virtual-input', key: 'virtual-input' },
];
const NAMES = {
  'zh-Hant': { 'game-turn-ux': '回合狀態列', 'ai-player-roster': 'AI 席位模型選單', 'game-core': '遊戲核心', 'game-barrier': '遊戲防護層', 'multi-context-table': '多 AI 牌桌', 'game-hud-kit': '遊戲頂欄工具組', 'virtual-input': '虛擬輸入' },
  'zh-Hans': { 'game-turn-ux': '回合状态栏', 'ai-player-roster': 'AI 席位模型菜单', 'game-core': '游戏核心', 'game-barrier': '游戏防护层', 'multi-context-table': '多 AI 牌桌', 'game-hud-kit': '游戏顶栏工具组', 'virtual-input': '虚拟输入' },
  en: { 'game-turn-ux': 'Turn status bar', 'ai-player-roster': 'AI seat model picker', 'game-core': 'Game core', 'game-barrier': 'Game barrier', 'multi-context-table': 'Multi-AI table', 'game-hud-kit': 'Game HUD kit', 'virtual-input': 'Virtual input' },
  ja: { 'game-turn-ux': 'ターン状態バー', 'ai-player-roster': 'AI 席モデル選択', 'game-core': 'ゲームコア', 'game-barrier': 'ゲームバリア', 'multi-context-table': 'マルチ AI テーブル', 'game-hud-kit': 'ゲーム HUD キット', 'virtual-input': 'バーチャル入力' },
  ko: { 'game-turn-ux': '턴 상태 바', 'ai-player-roster': 'AI 좌석 모델 선택', 'game-core': '게임 코어', 'game-barrier': '게임 배리어', 'multi-context-table': '멀티 AI 테이블', 'game-hud-kit': '게임 HUD 키트', 'virtual-input': '가상 입력' },
};
const ROLE_ORDER = ['wolf', 'wolfking', 'whitewolf', 'seer', 'witch', 'hunter', 'guard', 'villager'];
const cap = (r) => r[0].toUpperCase() + r.slice(1);
const roleKey = (r) => 'role' + cap(r);
const abilityKey = (r) => 'ability' + cap(r);
const TITLE_KEY = { wolfKing: 'titleWolfKing', caught: 'titleCaught', firstNightCheck: 'titleFirstNightCheck', sixthSense: 'titleSixthSense', goodWin: 'titleGoodWin', fooled: 'titleFooled' };
const CAST = { guard: 'castGuard', wolves: 'castWolves', witch: 'castWitch', seer: 'castSeer' };
const RESULT_KINDS = ['exile', 'tie', 'sheriff', 'badge-lost'];
const MARK_KEY = { doubt: 'markDoubt', wolf: 'markWolf', good: 'markGood' };
const STALL_MS = 60000;
const CAST_MS = 2000, SLOW_MS = 20000, DAWN_MS = 1200, ARROW_MS = 2000, PAUSE_MS = 600, CPS = 35;
// A long speech types faster, so none takes much more than TYPE_S seconds to appear.
const TYPE_S = 6;
const NOTES_KEY = 'wolf6:notes';
const SETUP_KEY = 'wolf6:setup';
const MUTE_KEY = 'wolf6:muted';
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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tiny synthesized sounds, so the card needs no audio files. */
function blips() {
  let ctx = null;
  const tone = (freq, ms, type = 'sine', gain = 0.06, delay = 0) => {
    try {
      ctx ||= new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      const o = ctx.createOscillator(), g = ctx.createGain();
      const at = ctx.currentTime + delay / 1000;
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(gain, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + ms / 1000);
    } catch { /* no audio on this device */ }
  };
  const SOUND = {
    'card:flip': () => { tone(520, 70, 'triangle'); tone(780, 90, 'triangle', 0.05, 70); },
    'night:start': () => { tone(330, 260, 'sine', 0.05); tone(220, 420, 'sine', 0.05, 200); },
    'dawn:safe': () => { tone(523, 140, 'triangle'); tone(659, 140, 'triangle', 0.06, 130); tone(784, 220, 'triangle', 0.06, 260); },
    'dawn:death': () => { tone(392, 220, 'sine', 0.06); tone(311, 380, 'sine', 0.06, 200); },
    'vote:placed': () => tone(740, 40, 'sine', 0.03),
    'vote:reveal': () => { for (let i = 0; i < 3; i++) tone(200 + i * 60, 60, 'square', 0.03, i * 90); },
    explode: () => { tone(90, 320, 'sawtooth', 0.09); tone(60, 520, 'square', 0.05, 60); },
    shot: () => { tone(120, 90, 'square', 0.1); tone(70, 260, 'sawtooth', 0.05, 40); },
    claw: () => { tone(160, 160, 'sawtooth', 0.07); tone(110, 260, 'sawtooth', 0.05, 120); },
    'match:end': () => { tone(523, 160, 'triangle'); tone(659, 160, 'triangle', 0.06, 150); tone(1046, 360, 'triangle', 0.06, 300); },
  };
  return {
    play(name) { SOUND[name]?.(); },
    close() { try { ctx?.close(); } catch { /* already closed */ } },
  };
}

export async function play(sdk, manifest) {
  const lang = wolfLocale(sdk.user?.get?.()?.locale);
  const t = WOLF_UI[lang];
  const names = NAMES[lang] || NAMES[lang.startsWith('zh') ? 'zh-Hant' : 'en'];
  sdk.stage.open('full');

  // ---- the frame: a header, then the board (table, side log, actions), layered panels on top
  const root = el('div', 'hr-card-wolf');
  root.lang = lang;
  const main = el('div', 'hr-wf-main');
  const loading = el('div', 'hr-wf-loading', '…');
  const head = el('header', 'hr-wf-head');
  const phaseEl = el('h2', 'hr-wf-phase');
  const subEl = el('p', 'hr-wf-sub');
  const headText = el('div', 'hr-wf-headtext');
  headText.append(phaseEl, subEl);
  const steps = el('ol', 'hr-wf-steps');
  const advBtn = button('hr-wf-advbtn', '', () => { sideTab = shownTab() === 'advisor' ? 'all' : 'advisor'; mark(); });
  const savesBtn = button('hr-wf-advbtn hr-wf-savesbtn', '', () => openSaves());
  head.append(headText, steps, advBtn, savesBtn);
  const board = el('div', 'hr-wf-board');
  const table = el('section', 'hr-wf-table');
  const seatsBox = el('div', 'hr-wf-seats');
  const centre = el('div', 'hr-wf-centre');
  centre.setAttribute('aria-live', 'polite');
  const strip = el('p', 'hr-wf-strip');
  const arrows = document.createElementNS(SVGNS, 'svg');
  arrows.setAttribute('class', 'hr-wf-arrows');
  arrows.setAttribute('aria-hidden', 'true');
  const seatEls = {};
  let seatKey = '';
  seatsBox.append(centre);
  table.append(seatsBox, arrows);
  const side = el('section', 'hr-wf-side');
  const sideTabs = el('div', 'hr-wf-sidetabs');
  sideTabs.setAttribute('role', 'tablist');
  const logBox = el('div', 'hr-wf-logbox');
  const logList = el('ol', 'hr-wf-log');
  logList.setAttribute('aria-live', 'polite');
  logBox.append(logList);
  // The log follows the newest line unless the player has scrolled up to read.
  let stick = true;
  logBox.addEventListener('scroll', () => { stick = logBox.scrollHeight - logBox.scrollTop - logBox.clientHeight < 48; });
  const follow = () => { if (stick) logBox.scrollTop = logBox.scrollHeight; };
  const advBox = el('div', 'hr-wf-advbox');
  side.append(sideTabs, logBox, advBox);
  const ops = el('div', 'hr-wf-ops');
  // The person panel does not stop the table: AI seats keep playing while the player reads.
  const pwrap = el('div', 'hr-wf-pwrap');
  const person = el('section', 'hr-wf-person');
  person.setAttribute('role', 'dialog');
  pwrap.append(person);
  pwrap.addEventListener('click', (e) => { if (e.target === pwrap) closePerson(); });
  pwrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePerson(); } });
  // Fixed parts, so a repaint never pulls the note field out from under the player's typing.
  const pTop = el('div', 'hr-wf-ptop');
  const pBody = el('div', 'hr-wf-pbody');
  const pMarks = el('div', 'hr-wf-marks');
  pMarks.setAttribute('role', 'group');
  const pNoteLabel = el('label', 'hr-wf-plabel');
  const pTabs = el('div', 'hr-wf-ptabs');
  pTabs.setAttribute('role', 'tablist');
  const pRows = el('ol', 'hr-wf-prows');
  person.append(pTop, pBody);
  board.append(table, strip, side, ops, pwrap);
  const intro = el('div', 'hr-wf-intro');
  const shade = el('div', 'hr-wf-shade');
  shade.addEventListener('click', (e) => { if (e.target === shade) closePeek(); });
  main.append(loading, head, board, intro, shade);
  for (const n of [head, board, intro, pwrap]) n.hidden = true;
  shade.hidden = true;
  // An open sheet is modal: keyboard focus stays in it. Tab past its last control wraps to the
  // first, and focus that lands behind it (a sheet that opened without taking focus, or Tab
  // from outside) moves into it.
  // A control repainted on every frame keeps keyboard focus by its data-fk key (see paint).
  const focusKey = (node, key) => { node.dataset.fk = key; return node; };
  const sheetControls = () => [...shade.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((n) => !n.disabled && n.getClientRects().length > 0);
  shade.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || shade.hidden) return;
    const list = sheetControls();
    if (!list.length) return;
    const edge = e.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? list.at(-1) : list[0]).focus(); }
  });
  root.addEventListener('focusin', (e) => {
    if (!shade.hidden && !shade.contains(e.target)) sheetControls()[0]?.focus();
  });
  new MutationObserver(() => {
    if (!shade.hidden && !shade.contains(document.activeElement)) sheetControls()[0]?.focus();
  }).observe(shade, { attributes: true, attributeFilter: ['hidden'], childList: true });
  root.append(el('style', '', css), main);
  sdk.stage.el().replaceChildren(root);
  // Three layouts from the card's own size, matching the container queries in style.mjs.
  let layout = 'tall';
  const measure = () => {
    const w = main.clientWidth, h = main.clientHeight;
    if (!w || !h) return;
    const next = w >= 600 && w >= 0.9 * h ? 'wide' : h < 520 ? 'short' : 'tall';
    if (next !== layout) { layout = next; mark(); }
  };

  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }, { createVirtualInput }, { createGameHud }, T, { createTurnUx }, { createRoster }] =
    await Promise.all(['core', 'barrier', 'virtual-input', 'game-hud-kit', 'multi-context-table', 'game-turn-ux', 'ai-player-roster'].map(load));
  const def = makeWolf(T);
  const seed = () => 'wolf6:' + Date.now();
  // Save slots (game-core 1.1.0): one autosave per conversation, copies the player keeps,
  // each named by saveLabel below.
  const game = core.createGame(def, sdk, { assetManifest: manifest, seed: seed(), slots: { label: saveLabel } });

  // ---- view state that is not game state
  const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let stage = 'back';           // back | role | night | dawn | day | vote | reveal | end
  let setup = { players: 9, level: 'standard' };
  try { setup = { ...setup, ...JSON.parse(localStorage.getItem(SETUP_KEY) || '{}') }; } catch { /* private mode */ }
  delete setup.mixed; // models are set per seat in the lobby now
  if (!BOARDS[setup.players]) setup.players = 9;
  if (!BOARDS[setup.players][setup.level]) setup.level = levelsFor(setup.players)[0];
  let prefer = 'random', pickerOpen = false;
  let target = null, poisoning = false, seerAck = false;
  let cast = 0, castAt = 0, nightAt = 0, nightDay = 0, nightOrder = ['wolves'];
  let aliveView = null;         // seat ids alive as the player last saw them, while a result is held back
  let voteSeq = 0, resultSeq = 0, revealAt = 0, revealDone = false;
  let shownSeq = 0, typing = null, pauseUntil = 0, dawnAt = 0;
  let notes = { runId: null, tags: {}, suspect: null, draft: '', memo: {}, acts: [] };
  let sideTab = null, personId = null, personTab = null, adviceSeen = '';
  let busy = false, booted = false, gen = 0, dirty = true, dirtyLog = false, peekSeat = null, settingsOpen = false;
  let hud = null;
  let wasCaught = false;
  let lockSeen = null;
  let refusal = null;          // why the core last refused to start an AI seat
  let watch = { key: '', since: 0 }; // when the table last moved while an AI seat is up
  let muted = (() => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } })();
  const sound = blips();
  let modelsBusy = false, modelsFailed = false;
  let modelPickerOpen = false;
  let advice = null;          // { key, busy, out, failed }

  const s0 = () => game.state;
  const SEATS = () => s0().seats;
  const ME = () => s0().human;
  const roleOf = (id) => s0().secret.roles[id];
  const myRole = () => roleOf(ME());
  const no = (id) => SEATS().indexOf(id) + 1;
  const name = (id) => (id === ME() ? t.you : fill(t.seatNo, { n: no(id) }));
  const persona = (id) => t.personas[s0().cast?.[id]] || null;
  // How the page calls a seat in running text: the persona's name, or the seat number before a deal.
  const who = (id) => (id === ME() ? t.you : persona(id)?.[0] || name(id));
  const roleName = (r) => t[roleKey(r)] || r;
  const aliveNow = (id) => !s0().out.includes(id);
  const aliveShown = (id) => (aliveView ? aliveView.includes(id) : aliveNow(id));
  const iAmAlive = () => aliveNow(ME());
  const myChannels = () => s0().table.seats.find((x) => x.seatId === ME())?.channels || ['public'];
  const mark = () => { dirty = true; };
  // The hook point for sound and effects: card:flip, night:start, dawn:safe, dawn:death,
  // vote:placed, vote:reveal, explode, shot, claw, match:end.
  const juice = (key) => { if (!muted) sound.play(key); };
  // Notes and seat model labels belong to the match, not to the table's current run: a load moves
  // the run, the match stays the same.
  const MATCH = () => matchKey(T, s0());
  // A seat's model as the table shows it: the full name with its lane, and the first word of
  // the name for the small seat card. Labels change only outside the night, so a model switched
  // for a seat acting at night does not tell the table who acted.
  let shownModels = {};
  const modelOf = (id) => shownModels[s0().ctx?.[id]]?.full || '';
  const modelShortOf = (id) => shownModels[s0().ctx?.[id]]?.short || '';
  const lineup = (n, level) => {
    const b = boardOf(n, level);
    return ROLE_ORDER.filter((r) => b[r]).map((r) => (b[r] > 1 ? `${b[r]} ${roleName(r)}` : roleName(r))).join(t.listSep);
  };
  const winRule = (n) => (edgeWin(n) ? t.winEdge : t.winCity);

  // ---- the player's own notes: tags, top suspect and draft. Kept on this device only, per match;
  // they never go into the game state or any AI input.
  function loadNotes() {
    const runId = MATCH();
    if (notes.runId === runId) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(NOTES_KEY)); } catch { /* private mode */ }
    const blank = { runId, tags: {}, suspect: null, draft: '', memo: {}, acts: [] };
    notes = saved?.runId === runId ? { ...blank, ...saved } : blank;
  }
  const saveNotes = () => { try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch { /* private mode */ } };

  // ---- what the player may see in the record
  const visible = (e) => e.channel === 'public' || myChannels().includes(e.channel);
  const SPEECH_TAG = { campaign: 'tagCampaign', sheriffpk: 'tagPk', pk: 'tagPk', last: 'tagLast' };
  function voteList(from, to) {
    const votes = s0().table.events.filter((x) => x.kind === 'vote' && x.seq > from && x.seq < to);
    return votes.map((v) => `${no(v.speaker)}→${v.target ? no(v.target) : t.abstainShort}`).join(t.listSep);
  }
  function logLine(e) {
    const k = e.action?.kind;
    if (e.kind === 'pass' && k === 'auto') return { text: fill(t.fallbackPass, { seat: name(e.speaker) }), fallback: true };
    if (e.kind === 'speech' || e.kind === 'pass') return { who: e.speaker, tag: SPEECH_TAG[e.phase] ? t[SPEECH_TAG[e.phase]] : '', text: e.kind === 'pass' ? t.passLine : e.text, speech: true };
    if (e.kind === 'vote' && e.speaker === ME()) return { text: e.target ? fill(t.actVote, { seat: name(e.target) }) : t.actAbstained, act: true };
    if (e.kind === 'vote' || e.kind === 'thought') return null;
    if (e.kind === 'signal') return { who: e.speaker, text: e.speaker === ME() ? t.signalSent : e.text, pack: true };
    if (e.kind === 'chat') return { who: e.speaker, text: e.text, pack: true };
    if (e.kind === 'pick') return e.speaker === ME() ? { text: fill(t.packWantsMe, { seat: name(e.action.target) }), act: true } : { who: e.speaker, text: fill(t.packWants, { who: name(e.speaker), seat: name(e.action.target) }), pack: true };
    if (k === 'dawn') {
      const out = e.action.meta.out.map((n) => name(SEATS()[n - 1]));
      return { text: out.length ? fill(t.dawnOut, { list: out.join(t.listSep) }) : t.dawnNone, sys: true };
    }
    if (k === 'exile' || k === 'tie' || k === 'sheriff' || (k === 'badge-lost' && e.action.meta?.why)) {
      const list = voteList(lastOpenBefore(e.seq), e.seq);
      return { text: resultText(e) + (list ? ' · ' + fill(t.voteLine, { list }) : ''), sys: true };
    }
    if (k === 'badge-lost') return { text: t.badgeLost, sys: true };
    if (k === 'campaign') return { text: fill(t.campaignList, { list: e.action.meta.cands.map((n) => name(SEATS()[n - 1])).join(t.listSep) }), sys: true };
    if (k === 'explode') return { text: fill(t.exploded, { seat: name(e.action.target) }), sys: true, loud: true };
    if (k === 'shot') return { text: fill(t.shot, { by: name(SEATS()[e.action.meta.by - 1]), seat: name(e.action.target) }), sys: true, loud: true };
    if (k === 'noshot') return { text: fill(t.noShot, { by: name(SEATS()[e.action.meta.by - 1]) }), sys: true };
    if (k === 'claw') return { text: fill(t.claw, { by: name(SEATS()[e.action.meta.by - 1]), seat: name(e.action.target) }), sys: true, loud: true };
    if (k === 'badge') return { text: e.action.target ? fill(t.badgePass, { by: name(SEATS()[e.action.meta.by - 1]), seat: name(e.action.target) }) : fill(t.badgeTear, { by: name(SEATS()[e.action.meta.by - 1]) }), sys: true };
    if (k === 'check') return { text: fill(t.checkResult, { seat: name(e.target), result: e.action.meta.result === 'wolf' ? t.wolf : t.good }), secret: true };
    if (k === 'victim') return { text: fill(t.victimTonight, { seat: name(e.action.target) }), secret: true };
    if (k === 'attack') return { text: fill(t.packAttack, { seat: name(e.action.target) }), pack: true };
    return null;
  }
  const lastOpenBefore = (seq) => s0().table.events.filter((x) => x.action?.kind === 'vote-open' && x.seq < seq).at(-1)?.seq ?? 0;
  function resultText(e) {
    const k = e.action.kind;
    if (k === 'sheriff') return fill(t.sheriffElected, { seat: name(e.action.target) });
    if (k === 'badge-lost') return t.badgeLost;
    if (k === 'tie') return fill(t.tieAgain, { list: e.action.meta.tied.map((n) => name(SEATS()[n - 1])).join(t.listSep) });
    if (!e.action.target) return t.tie;
    const n = s0().table.events.filter((x) => x.kind === 'vote' && x.seq > lastOpenBefore(e.seq) && x.seq < e.seq && x.target === e.action.target).length;
    return fill(t.exiled, { seat: name(e.action.target), n });
  }
  const isResult = (e) => RESULT_KINDS.includes(e.action?.kind) && !!e.action.meta?.why;
  // The next record entry the log may show now: results wait for their moment on the table.
  function nextEntry() {
    const s = s0();
    for (const e of s.table.events) {
      if (e.seq <= shownSeq || !visible(e) || !logLine(e)) continue;
      const k = e.action?.kind;
      if (stage === 'night' || stage === 'back' || stage === 'role') {
        if (k === 'dawn' || e.phase !== 'night') return null;
        // Tonight's victim reaches the witch only when the night gets to the witch.
        if (k === 'victim' && e.round === nightDay && nightOrder[cast] !== 'witch') return null;
      }
      if (stage === 'dawn' && k !== 'dawn') return null;
      if (stage === 'vote' && e.seq > voteSeq && !(e.kind === 'vote' && e.speaker === ME())) return null;
      if (stage === 'reveal' && (!revealDone || e.seq > resultSeq)) return null;
      return e;
    }
    return null;
  }
  const pendingSpeech = () => s0().table.events.some((e) => e.seq > shownSeq && (e.kind === 'speech' || e.kind === 'pass') && e.speaker !== ME());
  const caughtUp = () => !typing && !nextEntry() && Date.now() >= pauseUntil;

  // Each AI context's model, from community/ai-player-roster: the platform keeps it per seat,
  // so it holds across matches and loads. The lobby lists it; a failed seat can switch it.
  const seatRoster = createRoster({
    sdk,
    locale: lang,
    container: root,
    requiresTools: true,
    allowSpectate: false,
    minPlayers: 1,
    maxPlayers: AI_CONTEXTS.length,
    defaultActiveBots: AI_CONTEXTS.length,
    slots: AI_CONTEXTS.map((id) => ({ seatId: id, contextId: id, allowHuman: false })),
    personas: [],
    onChange: () => { if (stage !== 'night') showModels(); mark(); },
  });
  sdk.on('dispose', () => seatRoster.unmount());
  const seatModel = (ctx) => seatRoster.getState().seats.find((x) => x.seatId === ctx) || null;
  function showModels() {
    const seats = seatRoster.getState().seats.filter((x) => x.kind === 'bot');
    // When every seat follows the chat model, the cards would all say the same thing.
    const anyOwn = seats.some((x) => x.modelId);
    shownModels = {};
    for (const x of seats) {
      if (!x.modelName) continue;
      const full = x.modelLane ? `${x.modelName} · ${x.modelLane}` : x.modelName;
      shownModels[x.seatId] = { full, short: anyOwn ? x.modelName.split(/\s+/)[0] : '' };
    }
  }
  void seatRoster.syncFromHost().catch(() => {});

  // One status bar for every AI turn: thinking, cooldown, progress check, and failures with
  // Retry, Switch model and Skip. dismissible: false so closing it cannot start the next turn.
  const turnUx = createTurnUx({
    game, sdk, locale: lang, barrier: true, dismissible: false,
    onStatusChange: () => mark(),
    onSwitchModel: () => openSeatModels(),
    onSkip: () => skipSeat(),
    onOpenSlots: () => openSaves(),
    seatModel: (state) => reportModel(state?.error?.step),
  });
  const removeBanner = turnUx.renderBanner(main);
  sdk.on('dispose', () => { removeBanner(); turnUx.dispose(); });

  // ---- AI seats. Each seat answers through its own context, run through the turn status bar
  // (community/game-turn-ux). A seat that fails stops the table: the bar offers Retry,
  // Switch model (that seat's context only via community/ai-player-roster), and Skip, the
  // only path to the seat's rule-book move. An answer whose arrival is unknown is checked from the bar.
  const live = () => game.capabilities.contexts && game.capabilities.saves;
  let fellBack = null;
  const STOPPED = ['needs_reconcile', 'locked', 'rate_limited', 'failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported'];
  const turnStopped = () => STOPPED.includes(turnUx.getState().status);
  // After a rate-limit countdown the bar retries on its own while no aiTurn is running: wait for it.
  const turnRetrying = () => !busy && turnUx.getState().status === 'running';
  const FAILED = ['failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported'];
  const turnFailed = () => FAILED.includes(turnUx.getState().status);
  // The failed step names its context (vote_ai_3 -> ai_3); null when nothing is waiting.
  const failedCtx = () => { const st = game.turn.retryable?.()?.steps?.[0]?.step; return typeof st === 'string' ? st.slice(st.indexOf('_') + 1) : null; };
  const seatOfCtx = (ctx) => SEATS().find((id) => s0().ctx[id] === ctx) ?? null;
  // A failed night step must not name its seat: only the roles of that step act at night.
  // The error report's seat model line: the failing seat's model as the platform last told
  // us (the report gives the chat model separately). Left out at night, when naming it
  // could show who was acting.
  function reportModel(step) {
    if (typeof step !== 'string' || /^night_/.test(step) || s0().phase === 'night') return '';
    const m = seatModel(step.slice(step.indexOf('_') + 1));
    if (!m || m.modelKnown === false || !m.modelName) return '';
    if (!m.modelId) return `${m.modelName} (follows the chat model)`;
    return m.modelLane ? `${m.modelName} · ${m.modelLane}` : m.modelName;
  }
  const failedAtNight = () => /^night_/.test(game.turn.retryable?.()?.steps?.[0]?.step ?? '') || s0().phase === 'night';
  // Votes and the pack's night picks go out as one plan for the AI seats up to the player's
  // turn: the rules bind each next seat, and a plan writes the save once per seat plus one.
  function batchSeats(a) {
    const s = s0();
    const list = a.kind === 'vote' ? s.step.order.slice(s.step.at) : a.kind === 'night' && s.night.step === 'wolves' ? s.secret.pending : [a.seat];
    const out = [];
    // At most four seats a plan: the plan's admission holds every seat's worst case at once.
    for (const id of list) { if (id === ME() || out.length >= 4) break; out.push(id); }
    return out.length ? out : [a.seat];
  }
  async function aiTurn(a) {
    const my = gen;
    if (s0().table.activeSeat !== a.seat) {
      const bound = game.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' });
      if (!bound.ok) {
        // The core refuses while a restore runs or once the conversation needs restoring:
        // let the barrier offer restore or a new game instead of retrying in silence.
        if (refusal !== bound.error) console.warn('AI seat could not start', bound.error);
        refusal = bound.error;
        if (/new game/i.test(bound.error || '') && !barrier.restoreOffered) barrier.offerRestore();
        return;
      }
    }
    refusal = null;
    if (live()) {
      const table = T.attachTable(s0().table);
      // Night steps carry no actor label: the bar must not say who acts in secret.
      const steps = batchSeats(a).map((seat) => ({ ...table.buildTurnStep(seat, { step: `${a.kind}_${s0().ctx[seat]}` }),
        actorLabel: a.kind === 'night' ? undefined : name(seat) }));
      await turnUx.execute(steps).catch((e) => console.warn('AI seat turn did not run', e?.message || e));
      return;
    }
    // Without contexts (local preview) every seat plays its rule-book move.
    await wait(a.kind === 'vote' ? 400 : 300);
    if (my !== gen) return;
    if (s0().table.activeSeat === a.seat) { const m = autoMove(s0()); if (m) game.dispatch(m.name, m.args, { source: 'system' }); }
  }
  // Skip: the player gives up on this seat's answer; the seat plays its rule-book move.
  function skipSeat() {
    const ctx = failedCtx();
    const seat = (ctx && seatOfCtx(ctx)) || current(s0())?.seat;
    if (!seat || seat === ME()) return false;
    if (s0().table.activeSeat !== seat && !game.dispatch('begin_turn', { seatId: seat }, { source: 'system' }).ok) { mark(); return false; }
    const m = autoMove(s0());
    const secret = s0().phase === 'night';
    if (!m || !game.dispatch(m.name, m.args, { source: 'system' }).ok) { mark(); return false; }
    fellBack = { seat: secret ? null : seat, at: Date.now() };
    mark();
    return true;
  }
  // Switch model for the seat that failed: its own context only, via community/ai-player-roster.
  async function openSeatModels() {
    const ctx = failedCtx() || s0().ctx[current(s0())?.seat];
    if (!ctx || !sdk.context?.models) return;
    const secret = failedAtNight();
    const seat = secret ? null : seatOfCtx(ctx);
    const title = seat ? fill(t.switchTitleSeat, { seat: name(seat) }) : t.switchTitle;
    modelPickerOpen = true;
    mark();
    try {
      // At night the seat stays unnamed; its new label waits for the day (showModels).
      await seatRoster.pickModel(ctx, { title });
    } finally {
      modelPickerOpen = false;
      mark();
    }
  }
  // Lobby: one AI context per seat after the player's. The picker is called first thing in the
  // click, as the stage's own picker needs.
  function pickSeatModel(i, opener) {
    void seatRoster.pickModel(AI_CONTEXTS[i], { title: fill(t.seatModelTitle, { n: i + 1 }), opener });
  }
  async function allSeatModels(run) {
    if (modelsBusy) return;
    modelsBusy = true; modelsFailed = false; mark();
    try { modelsFailed = !(await run())?.ok; } catch { modelsFailed = true; }
    finally { modelsBusy = false; mark(); }
  }
  // The advisor: its own context, given only what the player's seat can see. It runs when the
  // player is asked to speak or vote, and on request; never while it is already running.
  const adviceKey = () => { const st = s0().step; return `${s0().table.runId}:${s0().day}:${st?.kind}:${st?.why}`; };
  async function askAdvisor(key = adviceKey()) {
    if (advice?.busy || busy || !live()) return;
    advice = { key, busy: true };
    mark();
    // One quiet second try: a model that skipped the tool once usually calls it the next time.
    let out = null;
    for (let attempt = 0; attempt < 2 && !out; attempt++) {
      try {
        const vars = advisorVars(T, s0(), { tags: { ...notes.tags }, language: lang });
        const r = await sdk.context.run(ADVISOR, vars, { tool: 'advise', instance: 'advisor' });
        out = r?.toolCall?.valid ? r.toolCall.args : null;
        if (!out) console.warn('Advisor answered without its tool', r?.status, r?.reasonCode || '', r?.toolCall?.error || '');
      } catch (e) {
        console.warn('Advisor did not answer', e?.code || e?.message || e);
      }
    }
    advice = { key, busy: false, out, failed: !out };
    mark();
  }
  async function drive() {
    if (busy || blocked()) return;
    const s = s0();
    const a = current(s);
    if (!a || a.seat === ME()) return;
    const ok = (a.kind === 'night' && stage === 'night')
      || (a.kind === 'speak' && stage === 'day' && !queuedSpeech() && !(nextEntry() && !pendingSpeech()))
      || (a.kind === 'choose' && stage === 'day' && caughtUp())
      || (a.kind === 'vote' && stage === 'vote');
    if (!ok) return;
    busy = true;
    try { await aiTurn(a); } finally { busy = false; mark(); }
  }
  // While one answer is being typed, the next seat's request goes out: never two ahead.
  const queuedSpeech = () => s0().table.events.some((e) => e.seq > Math.max(shownSeq, typing?.seq ?? 0) && (e.kind === 'speech' || e.kind === 'pass') && e.speaker !== ME());
  // The advisor's answer is a paid call of its own: AI seats wait for it rather than overlap.
  // Why an AI seat has not moved for a minute, as a short code the page and QA can read.
  function stalledCode() {
    if (!watch.key || Date.now() - watch.since <= STALL_MS || turnStopped()) return ''; // the status bar already says why
    // An answer still on its way is slow, not stuck: say so only after two minutes.
    if (busy || turnRetrying()) return Date.now() - watch.since > 2 * STALL_MS ? 'waiting-answer' : '';
    if (refusal) return 'refused: ' + refusal;
    const why = [['boot', !booted], ['menu', !!hud?.drawerOpen], ['settings', settingsOpen], ['barrier', barrier.blocked],
      ['sheet', !shade.hidden || modelPickerOpen], ['locked', !!game.locked], ['turn', turnStopped()], ['advisor', !!advice?.busy]].find(([, on]) => on);
    return why ? 'blocked: ' + why[0] : 'idle: ' + stage;
  }
  const blocked = () => !booted || !!hud?.drawerOpen || settingsOpen || barrier.blocked || !shade.hidden || modelPickerOpen || !!game.locked || turnStopped() || turnRetrying() || !!advice?.busy;

  // ---- the clock: casting lines, typing, pauses and the hand-offs between stages
  const voteOpenSeq = () => [...s0().table.events].reverse().find((e) => e.action?.kind === 'vote-open')?.seq ?? 0;
  function tick() {
    const now = Date.now();
    const s = s0();
    if (stage === 'night') {
      const last = nightOrder.length - 1;
      const at = s.phase === 'night' && s.day === nightDay ? nightOrder.indexOf(s.night.step) : nightOrder.length;
      const humanHere = at === cast && current(s)?.seat === ME();
      const seerHold = nightOrder[cast] === 'seer' && myRole() === 'seer' && iAmAlive() && checkedTonight() && !seerAck;
      if (now - castAt >= CAST_MS && at > cast && !humanHere && !seerHold && cast < last) { cast++; castAt = now; mark(); }
      else if (cast === last && at > last && !seerHold && now - castAt >= CAST_MS) startDawn();
      else if (now - nightAt > SLOW_MS && cast === last && !centre.dataset.slow) { centre.dataset.slow = '1'; mark(); }
    }
    if (stage === 'dawn' && now - dawnAt >= DAWN_MS && !typing && !nextEntry()) { stage = 'day'; mark(); }
    if (typing) {
      typing.at = reduced() ? typing.text.length : typing.at + ((now - typing.last) / 1000) * Math.max(CPS, typing.text.length / TYPE_S);
      typing.last = now;
      if (typing.at >= typing.text.length) { shownSeq = typing.seq; typing = null; pauseUntil = now + (reduced() ? 0 : PAUSE_MS); mark(); }
      else dirtyLog = true;
    } else if (now >= pauseUntil) {
      const e = nextEntry();
      if (e) {
        const line = logLine(e);
        if (line.speech && e.speaker !== ME() && !reduced()) typing = { seq: e.seq, text: line.text, at: 0, last: now };
        else { shownSeq = e.seq; if (line.loud) juice(e.action.kind); }
        mark();
      }
    }
    if (stage === 'day' && caughtUp() && !busy) {
      if (s.phase === 'night') startNight();
      else if (s.phase === 'end') startEnd();
      else if (s.step?.kind === 'vote') startVote();
    }
    if (stage === 'vote' && !busy && !(s.step?.kind === 'vote' && voteOpenSeq() === voteSeq)) {
      const r = s.table.events.find((e) => e.seq > voteSeq && isResult(e));
      if (r) { stage = 'reveal'; resultSeq = r.seq; revealAt = now; revealDone = false; juice('vote:reveal'); mark(); }
    }
    if (stage === 'reveal' && !revealDone && now - revealAt >= ARROW_MS) { revealDone = true; mark(); }
    // The player's turn opens when the log has caught up: repaint the moment that changes.
    const caught = caughtUp();
    if (caught !== wasCaught) { wasCaught = caught; mark(); }
    if ((game.locked ?? null) !== lockSeen) { lockSeen = game.locked ?? null; mark(); }
    const up = current(s);
    const key = up && up.seat !== ME() ? `${s.table.nextSeq}|${up.seat}|${up.kind}` : '';
    if (key !== watch.key) { const was = stalledCode(); watch = { key, since: now }; if (was) mark(); }
    else if (key && now - watch.since > STALL_MS && !watch.shown) { watch.shown = true; mark(); }
    else if (key && now - watch.since > 2 * STALL_MS && !watch.long) { watch.long = true; mark(); }
    if (setup.advisor && caught && (stage === 'day' || stage === 'vote') && iAmAlive() && (myTurn('speak') || myTurn('vote')) && advice?.key !== adviceKey()) void askAdvisor();
    void drive();
    if (dirty) { dirty = dirtyLog = false; paint(); }
    else if (dirtyLog) { dirtyLog = false; if (!logBox.hidden) paintTyping(); }
  }

  function startNight() {
    const s = s0();
    stage = 'night'; cast = 0; castAt = nightAt = Date.now(); nightDay = s.day;
    nightOrder = nightSteps(s.n, s.level);
    target = null; poisoning = false; seerAck = false;
    aliveView = aliveIds(s);
    delete centre.dataset.slow;
    juice('night:start');
    mark();
  }
  function startDawn() {
    stage = 'dawn'; dawnAt = Date.now(); aliveView = null;
    showModels(); target = null;
    hud.showBanner(fill(t.dayOf, { n: nightDay }));
    juice((s0().secret.log.at(-1)?.died?.length ?? 0) ? 'dawn:death' : 'dawn:safe');
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function startVote() {
    stage = 'vote'; voteSeq = voteOpenSeq(); target = null;
    aliveView = aliveIds(s0());
    mark();
  }
  function afterReveal() {
    shownSeq = Math.max(shownSeq, resultSeq);
    aliveView = null; revealDone = false;
    stage = 'day';
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function startEnd() {
    stage = 'end'; aliveView = null; target = null;
    juice('match:end');
    void game.save.checkpoint().catch(() => {});
    mark();
  }

  // ---- player moves
  const checkedTonight = () => s0().secret.checks.some((c) => c.night === s0().day && c.seer === ME());
  // A progress lock (newer progress elsewhere, or a save that cannot be confirmed) stops
  // every turn: say so and ask for a reload instead of waiting in silence.
  const lockText = () => (game.locked ? (game.locked === 'newer_progress' ? t.newerProgress : t.progressUnverified) : '');
  function deal() {
    if (game.locked) { mark(); return; }
    try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch { /* private mode */ }
    const r = game.dispatch('deal', { players: setup.players, level: setup.level, prefer, lang }, { source: 'player' });
    if (!r.ok) return;
    juice('card:flip');
    shownSeq = 0; typing = null; aliveView = null;
    notes = { runId: MATCH(), tags: {}, suspect: null, draft: '', memo: {}, acts: [] }; saveNotes();
    personId = null; sideTab = null;
    input.value = '';
    seatKey = '';
    stage = 'role';
    advice = null;
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function act(cmd, args) {
    const step = cmd === 'night_choice' ? s0().night?.step : null;
    // The decision belongs before anything it sets off (the witch's move can run straight into dawn).
    const before = s0().table.events.at(-1)?.seq ?? 0;
    const r = game.dispatch(cmd, args, { source: 'player' });
    if (r.ok) { target = null; poisoning = false; if (cmd === 'vote') juice('vote:placed'); if (step === 'witch' || step === 'guard') noteAct(step, args, before); }
    mark();
    return r.ok;
  }
  const nightHere = () => {
    const s = s0();
    const step = s.phase === 'night' && s.day === nightDay ? s.night.step : null;
    return step && nightOrder.indexOf(step) === cast && myTurn('night') ? step : null;
  };
  function noteAct(step, a, after) {
    const seat = a.target ? name(a.target) : '';
    const text = step === 'guard' ? (a.target ? fill(t.actGuard, { seat }) : t.actGuardNone)
      : a.use === 'save' ? fill(t.actSave, { seat }) : a.use === 'poison' ? fill(t.actPoison, { seat }) : t.actNoPotion;
    notes.acts.push({ after, round: s0().day, text });
    saveNotes();
  }
  // A tap picks a target only while the player is choosing one and the seat is allowed.
  function trySelect(id) {
    const s = s0();
    if (!aliveShown(id)) return false;
    const a = current(s);
    const mine = a?.seat === ME();
    if (stage === 'night') {
      const step = nightHere();
      if (step === 'wolves' && !isWolf(roleOf(id))) { target = id; mark(); return true; }
      if (step === 'guard' && id !== s.secret.lastGuard) { target = id; mark(); return true; }
      if (step === 'seer' && !checkedTonight() && id !== ME()) { act('night_choice', { use: 'check', target: id }); return true; }
      if (step === 'witch' && poisoning && id !== ME()) { target = id; mark(); return true; }
      return false;
    }
    if (stage === 'vote' && mine && a.kind === 'vote' && id !== ME() && s.step.cands.includes(id)) { target = id; mark(); return true; }
    if (stage === 'day' && mine && a.kind === 'choose' && a.why !== 'direction' && chooseOptions(s, ME(), a.why).includes(id)) { target = id; mark(); return true; }
    return false;
  }
  function tapSeat(id) {
    if (stage === 'back' || stage === 'role' || trySelect(id)) return;
    if (id === ME()) openMine(); else openPerson(id);
  }
  // The player's read on a seat: shown on the table card, read by the advisor and the quick lines.
  function setMark(id, tag) {
    if (tag) notes.tags[id] = tag; else delete notes.tags[id];
    if (tag === 'wolf') notes.suspect = id;
    else if (notes.suspect === id) notes.suspect = SEATS().find((x) => notes.tags[x] === 'wolf') ?? null;
    saveNotes(); mark();
  }
  function sendSpeech() {
    const text = input.value.trim();
    if (!text || overLimit() || !myTurn('speak') || !caughtUp()) return;
    if (act('speak', { text })) { input.value = ''; notes.draft = ''; saveNotes(); shownSeq = Math.max(...s0().table.events.map((e) => e.seq)); }
  }
  const myTurn = (kind) => { const a = current(s0()); return a?.seat === ME() && a.kind === kind; };
  const canExplode = () => stage === 'day' && s0().step?.kind === 'speak' && s0().step.why !== 'last' && isWolf(myRole()) && iAmAlive();

  // The one main action for the stage, shared by the main button and the confirm key.
  function primary() {
    const s = s0();
    if (stage === 'back') return { label: t.cardBack, on: true, fn: deal };
    if (stage === 'role') return { label: fill(t.startNight, { n: 1 }), on: true, fn: startNight };
    if (stage === 'night') {
      const here = nightHere();
      if (here === 'wolves') return { label: target ? fill(t.confirmKill, { seat: name(target) }) : t.tapSeat, on: !!target && !overLimit(),
        fn: () => { if (act('night_choice', { use: 'kill', target, say: input.value.trim() })) { input.value = ''; notes.draft = ''; saveNotes(); } } };
      if (here === 'guard') return { label: target ? fill(t.confirmGuard, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('night_choice', { use: 'guard', target }) };
      if (nightOrder[cast] === 'seer' && myRole() === 'seer' && iAmAlive() && checkedTonight() && !seerAck) return { label: t.endNight, on: true, fn: () => { seerAck = true; mark(); } };
      if (here === 'seer') return { label: t.tapSeat, on: false, fn: null };
      if (here === 'witch' && poisoning) return { label: target ? fill(t.confirmPoison, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('night_choice', { use: 'poison', target }) };
      return null;
    }
    if (stage === 'day' && myTurn('speak') && caughtUp()) return { label: t.send, on: !!input.value.trim() && !overLimit(), fn: sendSpeech };
    if (stage === 'day' && myTurn('choose') && caughtUp()) {
      const why = s.step.why;
      if (why === 'direction') return null;
      const key = { shoot: 'confirmShoot', claw: 'confirmClaw', badge: 'confirmBadge' }[why];
      return { label: target ? fill(t[key], { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('choose', { target }) };
    }
    if (stage === 'vote' && myTurn('vote')) return { label: target ? fill(t.confirmVote, { seat: name(target) }) : t.tapSeat, on: !!target, fn: () => act('vote', { target }) };
    if (stage === 'reveal' && revealDone) return { label: t.continue, on: true, fn: afterReveal };
    if (stage === 'end') return { label: t.again, on: true, fn: () => { prefer = 'random'; stage = 'back'; mark(); } };
    return null;
  }

  // ---- drawing
  // A soft limit: dictation and paste may run past it, the count says by how much and sending
  // waits, so nothing the player said is cut off without them seeing it.
  const input = el('textarea', 'hr-wf-input');
  input.rows = 1;
  let fieldMax = LIMITS.playerSpeech;
  const overLimit = () => input.value.trim().length > fieldMax;
  input.placeholder = t.speakPlaceholder;
  input.setAttribute('aria-label', t.speakPlaceholder);
  const count = el('span', 'hr-wf-count');
  count.setAttribute('aria-live', 'polite');
  // The field grows with the text up to its CSS max-height, then scrolls inside.
  function fitField() {
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
    const over = input.value.trim().length - fieldMax;
    count.textContent = over > 0 ? fill(t.overLimit, { n: over }) : `${input.value.length}/${fieldMax}`;
    count.classList.toggle('over', over > 0);
    fieldRow.classList.toggle('over', over > 0);
  }
  input.addEventListener('input', () => { notes.draft = input.value; saveNotes(); fitField(); mark(); });
  // On a touch keyboard Enter starts a new line and the button sends; with a keyboard Enter sends
  // and Shift+Enter starts a new line.
  const touchKeys = () => matchMedia('(pointer: coarse)').matches;
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || touchKeys()) return;
    e.preventDefault();
    const p = primary(); if (p?.on) p.fn();
  });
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
  function paintHead() {
    const s = s0();
    const stepWord = { dawn: t.stepDawn, day: t.stepSpeak, vote: t.stepVote, reveal: t.stepVote }[stage];
    phaseEl.textContent = stage === 'night' ? fill(t.nightOf, { n: nightDay })
      : stage === 'end' ? (s.winner === 'good' ? t.goodWins : t.wolfWins)
        : stepWord ? `${fill(t.dayOf, { n: s.day })} · ${stepWord}` : t.brand;
    const alive = SEATS().filter(aliveShown).length;
    subEl.textContent = s.n ? fill(t.subLine, { n: s.n, level: t['level' + cap(s.level || 'standard')], alive })
      + (s.sheriff && stage !== 'back' ? ' · ' + fill(t.subSheriff, { seat: name(s.sheriff) }) : '') : '';
    savesBtn.textContent = t.savesBtn;
    const adv = advisorOn();
    advBtn.hidden = !adv;
    if (adv) {
      const open = shownTab() === 'advisor';
      if (open && advice?.key) adviceSeen = advice.key;
      advBtn.textContent = open ? t.backToLog : t.advisorTitle + (advice?.busy ? ' …' : advice?.out && adviceSeen !== advice.key ? ' •' : '');
      advBtn.setAttribute('aria-pressed', String(open));
    }
  }

  // ---- seat cards: a half-body portrait, the seat number, and the
  // player's own read below the name. Three placements share one set of cards: an ellipse
  // (wide), two rows with the speaker line between them (tall), one scrolling row (short).
  // Portraits come from art/portraits-meta.json: per persona the picture, its colour, where the
  // face sits for the tall card, and a square face crop for the round avatar in the log. Until
  // (or unless) it loads, cards show the persona colour behind the seat number.
  let portraits = {}, artLoaded = false;
  const artUrl = (key) => { try { return `url("${game.assets.url(key)}")`; } catch { return 'none'; } };
  async function loadArt() {
    if (artLoaded) return;
    artLoaded = true;
    for (const [k, key] of [['--wf-bg-day', 'bg-day'], ['--wf-bg-night', 'bg-night'], ['--wf-role-back', 'role-back']]) root.style.setProperty(k, artUrl(key));
    try {
      const meta = await (await fetch(game.assets.url('portraits-meta'), { credentials: 'omit' })).json();
      const next = {};
      for (const [key, p] of Object.entries(meta.portraits ?? {})) {
        if (!PERSONAS[p.v3Key]) continue;
        const W = p.width || 600, H = p.height || 800;
        const c = p.avatarCrop ?? { x: 0.15, y: 0.09, size: 0.7 };
        const side = c.size * W;
        // The face square as a background: scale it to fill the circle, then slide it into view.
        next[p.v3Key] = { img: artUrl(key), color: p.color, pos: p.cardObjectPosition || '50% 18%',
          size: `${((W / side) * 100).toFixed(1)}% auto`,
          at: `${((c.x * W) / (W - side) * 100).toFixed(1)}% ${((c.y * H) / (H - side) * 100).toFixed(1)}%` };
      }
      portraits = next;
      mark();
    } catch (e) { console.warn('Portraits did not load', e?.message || e); }
  }
  const look = (id) => portraits[s0().cast?.[id]] ?? null;
  // Puts a seat's portrait on an element as CSS variables; the stylesheet draws it.
  function dress(node, id) {
    const lk = look(id);
    node.style.setProperty('--face', lk?.img ?? 'none');
    node.style.setProperty('--char', lk?.color ?? '#454a5c');
    if (lk) { node.style.setProperty('--pos', lk.pos); node.style.setProperty('--msize', lk.size); node.style.setProperty('--mat', lk.at); }
    return node;
  }
  function placeSeats() {
    const seats = SEATS();
    const key = seats.join() + '|' + ME();
    if (key === seatKey) return;
    seatKey = key;
    for (const id of Object.keys(seatEls)) { seatEls[id].remove(); delete seatEls[id]; }
    const n = seats.length;
    const mine = seats.indexOf(ME());
    const top = Math.ceil(n / 2);
    table.dataset.n = String(n);
    seatsBox.style.setProperty('--cols', String(top * 2));
    seats.forEach((id, i) => {
      const box = el('div', 'hr-wf-seat');
      // wide: you at the bottom of an ellipse, the rest clockwise
      const a = (((i - mine + n) % n) / n) * Math.PI * 2;
      box.style.setProperty('--x', (50 - 40 * Math.sin(a)).toFixed(1) + '%');
      box.style.setProperty('--y', (50 + 37 * Math.cos(a)).toFixed(1) + '%');
      // tall: 1..top left to right on the top row, the rest right to left below
      const j = n - 1 - i;
      box.style.setProperty('--r', i < top ? '1' : '3');
      box.style.setProperty('--c', String(i < top ? 2 * i + 1 : 2 * j + 1 + (n % 2)));
      // short: one row starting from you
      box.style.setProperty('--o', String((i - mine + n) % n));
      seatEls[id] = box;
      seatsBox.append(box);
    });
  }
  function seatStatus(id) {
    const s = s0();
    if (stage === 'end') return { text: roleName(roleOf(id)), cls: 'role' + (isWolf(roleOf(id)) ? ' wolf' : '') };
    if (!aliveShown(id)) return { text: '', cls: '' };
    if (stage === 'reveal') {
      const n = s.table.events.filter((e) => e.kind === 'vote' && e.seq > voteSeq && e.seq < resultSeq && e.target === id).length;
      return n ? { text: fill(n === 1 ? t.voteCountOne : t.voteCount, { n }), cls: 'tally' } : { text: '', cls: '' };
    }
    if (speakerNow() === id) return { text: t.speakingNow, cls: 'speaking' };
    const a = current(s);
    if (stage === 'day' && a?.kind === 'speak' && a.seat === id && id !== ME()) return { text: t.preparing, cls: 'next' };
    if (stage === 'vote' && s.voted.includes(id)) return { text: t.voted, cls: 'voted' };
    return { text: '', cls: '' };
  }
  // Who the speaker line names: the seat being typed out, or the player once it is their turn.
  function speakerNow() {
    if (typing) return s0().table.events.find((e) => e.seq === typing.seq)?.speaker ?? null;
    const a = current(s0());
    return stage === 'day' && a?.kind === 'speak' && a.seat === ME() && caughtUp() ? ME() : null;
  }
  const deadShort = (id) => {
    const d = s0().deaths.find((x) => x.seat === id);
    return !d ? t.deadOther : d.how === 'vote' ? t.deadDay : d.how === 'night' || d.how === 'poison' ? t.deadNight : t.deadOther;
  };
  function paintSeats() {
    placeSeats();
    const s = s0();
    const stamps = {};
    if (myRole() === 'seer') for (const c of s.secret.checks) if (c.seer === ME()) stamps[c.target] = c.wolf;
    const witchSees = stage === 'night' && nightHere() === 'witch' && s.secret.potions.save ? s.secret.kill : null;
    for (const id of SEATS()) {
      const box = seatEls[id];
      const alive = aliveShown(id);
      const st = seatStatus(id);
      const tag = id !== ME() ? notes.tags[id] : null;
      box.className = 'hr-wf-seat' + (id === ME() ? ' me' : '') + (alive ? '' : ' out') + (target === id ? ' target' : '') + (witchSees === id ? ' victim' : '') + (st.cls ? ' ' + st.cls : '');
      const p = persona(id);
      dress(box, id);
      const av = button('hr-wf-avatar', '', () => tapSeat(id));
      av.dataset.fk = 'av-' + id;
      av.setAttribute('aria-label', [name(id), p?.[0], alive ? st.text : deadShort(id), tag ? t[MARK_KEY[tag]] : '', id !== ME() ? modelOf(id) : ''].filter(Boolean).join('，'));
      // Badges sit on the card itself, so every layout keeps them in the same corners.
      av.append(el('span', 'hr-wf-no', String(no(id))));
      if (s.sheriff === id && stage !== 'back') av.append(el('span', 'hr-wf-badge', t.badgeShort));
      if (id !== ME() && isWolf(myRole()) && isWolf(roleOf(id)) && stage !== 'back') {
        const m = el('span', 'hr-wf-mate'); m.title = t.teammate; m.append(svg(PAW)); av.append(m);
      }
      if (id in stamps) av.append(el('span', 'hr-wf-stamp' + (stamps[id] ? ' wolf' : ''), stamps[id] ? t.wolf : t.good));
      if (!alive) av.append(el('span', 'hr-wf-dead', deadShort(id)));
      const parts = [av];
      parts.push(el('span', 'hr-wf-name', id === ME() ? t.you : p?.[0] || name(id)));
      const short = id !== ME() && stage !== 'back' ? modelShortOf(id) : '';
      if (short) { const ml = el('span', 'hr-wf-model', short); ml.setAttribute('aria-hidden', 'true'); parts.push(ml); }
      parts.push(st.text ? el('span', 'hr-wf-status', st.text) : el('span', 'hr-wf-status mark' + (tag ? ' ' + tag : ''), tag ? t[MARK_KEY[tag]] : ''));
      box.replaceChildren(...parts);
    }
  }

  function paintCentre() {
    const s = s0();
    let text = '';
    const now = speakerNow();
    if (stage === 'night') text = centre.dataset.slow ? t.castSlow : t[CAST[nightOrder[cast]]];
    else if (stage === 'dawn') text = fill(t.dayOf, { n: nightDay });
    else if (stage === 'day' && now) text = `${t.speakingNow}：${now === ME() ? t.you : `${name(now)} ${who(now)}`}`;
    else if (stage === 'day') text = s.step?.why === 'campaign' || s.step?.why === 'sheriffpk' ? t.campaignNow : s.step?.why === 'last' ? t.lastWordsNow : fill(t.dayOf, { n: s.day });
    else if (stage === 'vote') text = myTurn('vote') ? voteOpenText() : votedText();
    else if (stage === 'reveal') { const r = s.table.events.find((e) => e.seq === resultSeq); text = revealDone && r ? resultText(r) : '…'; }
    else if (stage === 'end') text = s.winner === 'good' ? t.goodWins : t.wolfWins;
    const head = stage === 'night' ? fill(t.nightOf, { n: nightDay }) : '';
    centre.replaceChildren(...(head ? [el('b', '', head)] : []), el('span', '', text));
    strip.textContent = text;
  }
  // Between the last ballot and the reveal the rules may already be on the next step.
  const votedText = () => {
    const st = s0().step;
    return st?.kind === 'vote' ? fill(t.votedCount, { n: s0().voted.length, total: st.order.length, left: st.order.length - s0().voted.length }) : '…';
  };
  const voteOpenText = () => ({ sheriff: t.voteSheriff, sheriffpk: t.voteSheriff, pk: t.votePk }[s0().step?.why] ?? t.voteOpen);

  function paintArrows() {
    arrows.replaceChildren();
    if (stage !== 'reveal' || layout === 'short') return;
    const box = table.getBoundingClientRect();
    if (!box.width) return;
    arrows.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const centreOf = (id) => {
      const r = seatEls[id]?.querySelector('.hr-wf-avatar')?.getBoundingClientRect();
      return r ? [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, Math.min(r.width, r.height) / 2] : null;
    };
    const defs = document.createElementNS(SVGNS, 'defs');
    defs.innerHTML = '<marker id="hr-wf-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>';
    arrows.append(defs);
    for (const v of s0().table.events.filter((e) => e.kind === 'vote' && e.seq > voteSeq && e.seq < resultSeq && e.target)) {
      const a = centreOf(v.speaker), b = centreOf(v.target);
      if (!a || !b) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const line = document.createElementNS(SVGNS, 'line');
      line.setAttribute('x1', a[0] + (dx / len) * a[2]); line.setAttribute('y1', a[1] + (dy / len) * a[2]);
      line.setAttribute('x2', b[0] - (dx / len) * (b[2] + 4)); line.setAttribute('y2', b[1] - (dy / len) * (b[2] + 4));
      line.setAttribute('class', v.speaker === ME() ? 'mine' : '');
      line.setAttribute('marker-end', 'url(#hr-wf-head)');
      arrows.append(line);
    }
  }

  // ---- the side: this round's talk, the full log, or the advisor
  const advisorOn = () => !!setup.advisor && live() && iAmAlive() && !['back', 'role', 'end'].includes(stage);
  function shownTab() {
    if (stage === 'end') return 'all';
    if (sideTab === 'advisor' && advisorOn()) return 'advisor';
    if (sideTab === 'round' || sideTab === 'all') return layout === 'wide' ? sideTab : 'all';
    return layout === 'wide' ? 'round' : 'all';
  }
  function paintSide() {
    const tab = shownTab();
    const list = [['round', t.tabRound], ['all', t.tabAll], ...(advisorOn() ? [['advisor', t.advisorTitle]] : [])];
    sideTabs.replaceChildren(...list.map(([k, label]) => {
      const b = button('hr-wf-sidetab', label + (k === 'advisor' && advice?.busy ? ' …' : ''), () => { sideTab = k; mark(); });
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(k === tab));
      b.dataset.fk = 'tab-' + k;
      return b;
    }));
    logBox.hidden = tab === 'advisor';
    advBox.hidden = tab !== 'advisor';
    if (tab === 'advisor') { if (advice?.key) adviceSeen = advice.key; advBox.replaceChildren(advisorPanel()); }
    else paintLog();
  }
  // Tags under an AI speech: the role it claims, the check it announces, the seat it points at.
  function claimTags(e) {
    const out = [];
    const c = e.action?.kind === 'claim' ? e.action.meta : null;
    if (c?.role) out.push(['claim', fill(t.claimRole, { role: roleName(c.role) })]);
    if (c?.seat && SEATS().includes(c.seat)) out.push([c.result === 'wolf' ? 'wolf' : 'good', fill(c.result === 'wolf' ? t.claimWolf : t.claimGood, { seat: name(c.seat) })]);
    if (e.target && e.target !== c?.seat) out.push(['point', fill(t.pointAt, { seat: name(e.target) })]);
    return out;
  }
  function tagRow(tags) {
    const row = el('span', 'hr-wf-tags');
    for (const [k, text] of tags) row.append(el('span', 'hr-wf-ctag ' + k, text));
    return row;
  }
  function msgItem(e, line) {
    const typingNow = typing?.seq === e.seq;
    const text = typingNow ? line.text.slice(0, Math.floor(typing.at)) : line.text;
    const bubble = el('span', 'hr-wf-bubble' + (typingNow ? ' typing' : ''), text);
    if (line.speech && e.speaker === ME()) {
      const li = el('li', 'hr-wf-msg me');
      li.append(el('span', 'hr-wf-who', `${t.you} · ${name(ME())}`), bubble);
      return li;
    }
    if (line.speech) {
      const li = el('li', 'hr-wf-msg ai');
      const av = dress(button('hr-wf-mini', '', () => openPerson(e.speaker)), e.speaker);
      av.append(el('span', 'hr-wf-mininum', String(no(e.speaker))));
      av.setAttribute('aria-label', `${name(e.speaker)} ${who(e.speaker)}`);
      li.style.setProperty('--char', look(e.speaker)?.color ?? '#454a5c');
      const body = el('div', 'hr-wf-msgbody');
      body.append(el('span', 'hr-wf-who', `${name(e.speaker)} ${who(e.speaker)}${line.tag ? ' · ' + line.tag : ''}${s0().sheriff === e.speaker ? ' · ' + t.badgeShort : ''}`), bubble);
      const tags = typingNow ? [] : claimTags(e);
      if (tags.length) body.append(tagRow(tags));
      li.append(av, body);
      if (typingNow) li.addEventListener('click', () => { typing.at = typing.text.length; mark(); });
      return li;
    }
    if (line.act) return actItem(line.text);
    const li = el('li', 'hr-wf-msg ' + (line.fallback ? 'fallback' : line.loud ? 'sys loud' : line.sys ? 'sys' : line.secret ? 'secret' : 'pack'));
    if (line.fallback) li.append(el('span', 'hr-wf-fb', t.fallbackBadge));
    if (line.secret) li.append(el('span', 'hr-wf-who', t.secretLabel));
    if (line.pack && line.who && e.kind === 'chat') li.append(el('span', 'hr-wf-who', `${name(line.who)} ${who(line.who)}`));
    li.append(bubble);
    return li;
  }
  const actItem = (text) => {
    const li = el('li', 'hr-wf-msg act');
    li.append(el('span', 'hr-wf-who', t.actLabel), el('span', 'hr-wf-bubble', text));
    return li;
  };
  const headOf = (e) => fill(e.phase === 'night' || e.phase === 'deal' ? t.nightOf : t.dayOf, { n: e.round });
  function paintLog() {
    const s = s0();
    const items = [];
    if (stage === 'end') { paintEnd(items); logList.replaceChildren(...items); return; }
    const rows = [];
    const acts = [...(notes.acts ?? [])];
    let top = 0;
    for (const e of s.table.events) {
      const show = e.seq <= shownSeq || typing?.seq === e.seq;
      if (!show || !visible(e)) continue;
      const line = logLine(e);
      if (!line) continue;
      while (acts.length && acts[0].after < e.seq) { const a = acts.shift(); rows.push({ head: fill(t.nightOf, { n: a.round }), node: actItem(a.text) }); }
      rows.push({ head: headOf(e), node: msgItem(e, line) });
      top = e.seq;
    }
    for (const a of acts) if (a.after <= Math.max(top, shownSeq)) rows.push({ head: fill(t.nightOf, { n: a.round }), node: actItem(a.text) });
    const last = rows.at(-1)?.head;
    let lastHead = '';
    for (const r of rows) {
      if (shownTab() === 'round' && r.head !== last) continue;
      if (r.head !== lastHead) { items.push(el('li', 'head', r.head)); lastHead = r.head; }
      items.push(r.node);
    }
    logList.replaceChildren(...items);
    follow();
  }
  // While a line types out only its own text changes.
  function paintTyping() {
    const node = logList.querySelector('.typing');
    if (!node || !typing) { paintLog(); return; }
    node.textContent = typing.text.slice(0, Math.floor(typing.at));
    follow();
  }

  // ---- the person panel: who they are, what was said about them, the player's read and notes,
  // and what they said and voted day by day. Only what the player has already seen.
  const noteInput = el('input', 'hr-wf-input hr-wf-noteinput');
  noteInput.type = 'text';
  noteInput.maxLength = 80;
  noteInput.id = 'hr-wf-note';
  noteInput.placeholder = t.notePlaceholder;
  noteInput.addEventListener('input', () => { if (personId) { notes.memo[personId] = noteInput.value; saveNotes(); } });
  let personFrom = null; // focus key of what opened the panel; the element itself is rebuilt by then
  function openPerson(id) {
    if (!SEATS().includes(id) || id === ME()) return;
    personFrom = document.activeElement?.dataset?.fk || 'av-' + id;
    personId = id; personTab = null;
    noteInput.value = notes.memo?.[id] ?? '';
    paintPerson();
    pTop.querySelector('.hr-wf-close')?.focus();
    mark();
  }
  function closePerson() {
    personId = null;
    paintPerson();
    if (personFrom) root.querySelector(`[data-fk="${personFrom}"]`)?.focus();
    mark();
  }
  const seenSpeech = (id) => s0().table.events.filter((e) => e.seq <= shownSeq && visible(e) && (e.kind === 'speech' || e.kind === 'pass') && e.speaker === id);
  function seenVotes() {
    const ev = s0().table.events;
    return ev.filter((e) => isResult(e) && e.seq <= shownSeq).map((r) => {
      const from = lastOpenBefore(r.seq);
      return { day: r.round, why: r.action.meta.why, ballots: ev.filter((v) => v.kind === 'vote' && v.seq > from && v.seq < r.seq) };
    });
  }
  const voteKind = (why) => t['voteKind' + cap(why === 'sheriffpk' ? 'sheriffpk' : why)] || t.voteKindDay;
  function voteRow(v, id) {
    const mine = v.ballots.find((b) => b.speaker === id);
    const by = v.ballots.filter((b) => b.target === id).map((b) => name(b.speaker));
    if (!mine && !by.length) return null;
    const parts = [];
    if (mine) parts.push(mine.target ? fill(t.voteFor, { seat: name(mine.target) }) : t.voteNone);
    if (by.length) parts.push(fill(t.votedBy, { list: by.join(t.listSep) }));
    return { day: v.day, when: `${fill(t.dayOf, { n: v.day })} · ${voteKind(v.why)}`, text: parts.join(' · '), vote: true };
  }
  function aboutTags(id) {
    const out = [];
    const s = s0();
    if (!aliveShown(id)) {
      const d = s.deaths.find((x) => x.seat === id);
      if (d) out.push(['dead', fill(d.how === 'vote' ? t.outDay : d.how === 'night' || d.how === 'poison' ? t.outNight : t.outOther, { n: d.day })]);
    }
    if (stage === 'end') out.push([isWolf(roleOf(id)) ? 'wolf' : 'good', roleName(roleOf(id))]);
    if (isWolf(myRole()) && isWolf(roleOf(id))) out.push(['wolf', t.mateMark]);
    const mine = s.secret.checks.filter((c) => c.seer === ME() && c.target === id).at(-1);
    if (myRole() === 'seer' && mine) out.push([mine.wolf ? 'wolf' : 'good', fill(t.seerSaw, { result: mine.wolf ? t.wolf : t.good })]);
    const said = s.table.events.filter((e) => e.seq <= shownSeq && visible(e) && e.kind === 'speech');
    const own = said.filter((e) => e.speaker === id && e.action?.meta?.role).at(-1);
    if (own) out.push(['claim', fill(t.claimRole, { role: roleName(own.action.meta.role) })]);
    for (const e of said) {
      const c = e.action?.kind === 'claim' ? e.action.meta : null;
      if (c?.seat === id && e.speaker !== id) out.push([c.result === 'wolf' ? 'wolf' : 'good', fill(c.result === 'wolf' ? t.aboutWolf : t.aboutGood, { by: name(e.speaker) })]);
    }
    const pointed = [...new Set(said.filter((e) => e.target === id && e.speaker !== id).map((e) => e.speaker))];
    if (pointed.length) out.push(['point', fill(t.aboutPointed, { list: pointed.map(name).join(t.listSep) })]);
    if (modelOf(id)) out.push(['model', fill(t.modelLabel, { name: modelOf(id) })]);
    return out;
  }
  function paintPerson() {
    pwrap.hidden = !personId || stage === 'back' || stage === 'role';
    if (pwrap.hidden) return;
    const id = personId;
    const s = s0();
    const p = persona(id);
    person.setAttribute('aria-label', `${name(id)} ${p?.[0] ?? ''}`);
    const art = dress(el('div', 'hr-wf-part'), id);
    const info = el('div', 'hr-wf-pinfo');
    info.append(el('h3', '', `${name(id)} ${p?.[0] ?? ''}`), el('p', 'hr-wf-pline', p?.[1] ?? ''));
    const tags = aboutTags(id);
    if (tags.length) info.append(tagRow(tags));
    const close = button('hr-wf-close', '×', closePerson);
    close.setAttribute('aria-label', t.close);
    close.dataset.fk = 'pclose';
    pTop.replaceChildren(art, info, close);
    pMarks.setAttribute('aria-label', t.markTitle);
    const marks = [];
    for (const [k, label] of [['wolf', t.markWolf], ['good', t.markGood], ['doubt', t.markDoubt], [null, t.markClear]]) {
      const on = (notes.tags[id] ?? null) === k && k !== null;
      const b = button('hr-wf-markbtn' + (k ? ' ' + k : '') + (on ? ' on' : ''), label, () => setMark(id, k));
      b.dataset.fk = 'mark-' + k;
      if (k) b.setAttribute('aria-pressed', String(on));
      marks.push(b);
    }
    pMarks.replaceChildren(...marks);
    pNoteLabel.textContent = t.noteLabel;
    pNoteLabel.htmlFor = noteInput.id;
    // Day tabs for each day this seat has spoken, plus the vote record.
    const lines = seenSpeech(id);
    const votes = seenVotes().map((v) => voteRow(v, id)).filter(Boolean);
    const days = [...new Set([...lines.map((e) => e.round), ...votes.map((v) => v.day)])].sort((a, b) => a - b);
    if (!days.length) days.push(Math.max(1, s.day));
    if (personTab == null || (personTab !== 'votes' && !days.includes(personTab))) personTab = days.at(-1);
    const tabs = [];
    for (const k of [...days, 'votes']) {
      const b = button('hr-wf-sidetab', k === 'votes' ? t.voteTab : fill(t.dayOf, { n: k }), () => { personTab = k; mark(); });
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(k === personTab));
      b.dataset.fk = 'ptab-' + k;
      tabs.push(b);
    }
    pTabs.replaceChildren(...tabs);
    const rows = [];
    const items = personTab === 'votes' ? votes
      : [...lines.filter((e) => e.round === personTab).map((e) => ({ when: SPEECH_TAG[e.phase] ? t[SPEECH_TAG[e.phase]] : t.stepSpeak, text: e.kind === 'pass' ? t.passLine : e.text, tags: claimTags(e) })),
        ...votes.filter((v) => v.day === personTab)];
    for (const r of items) {
      const li = el('li', r.vote ? 'vote' : '');
      li.append(el('small', '', r.when), el('span', '', r.text));
      if (r.tags?.length) li.append(tagRow(r.tags));
      rows.push(li);
    }
    if (!items.length) rows.push(el('li', 'empty', personTab === 'votes' ? t.noVotes : t.noLines));
    pRows.replaceChildren(...rows);
    if (!pBody.childElementCount) pBody.append(pMarks, pNoteLabel, noteInput, pTabs, pRows);
  }

  function paintEnd(items) {
    const s = s0();
    const best = bestThought(s);
    const firstAi = SEATS().find((id) => id !== ME());
    const card = el('li', 'hr-wf-quote');
    if (best) {
      card.append(el('small', '', t.bestLine), el('q', '', best.text.slice(0, 60)), el('cite', '', `${who(best.seat)} · ${roleName(roleOf(best.seat))}`));
      card.append(focusKey(button('hr-wf-btn hr-wf-peekbtn', `${fill(t.peekAll, { n: SEATS().length - 1 })} ›`, () => openPeek(best.seat)), 'peek'));
    } else card.append(focusKey(button('hr-wf-btn hr-wf-peekbtn', `${fill(t.peekAll, { n: SEATS().length - 1 })} ›`, () => openPeek(firstAi)), 'peek'));
    items.push(card);
    const title = el('li', 'hr-wf-title');
    title.append(el('small', '', t.yourTitle), el('span', 'hr-wf-chip', t[TITLE_KEY[humanTitle(s, { suspect: notes.suspect })]]));
    items.push(title);
    const review = el('li', 'hr-wf-title');
    review.append(focusKey(button('hr-wf-btn', `${t.reviewBtn} ›`, openReview), 'review'));
    items.push(review);
  }

  function choiceRow(buttons) {
    const row = el('div', 'hr-wf-row');
    row.append(...buttons);
    return row;
  }
  function paintOps() {
    const s = s0();
    const parts = [];
    let hint = '';
    const chips = [];
    let field = false;
    const extra = [];
    fieldMax = LIMITS.playerSpeech;
    input.placeholder = t.speakPlaceholder;
    if (stage === 'night') {
      const here = nightHere();
      if (!iAmAlive()) hint = t.dead;
      else if (here === 'wolves') {
        const wants = s.table.events.filter((e) => e.kind === 'pick' && e.round === s.day && e.speaker !== ME());
        hint = wants.length ? wants.map((e) => fill(t.packWants, { who: name(e.speaker), seat: name(e.action.target) })).join('；') : t.pickKill;
        if (roleAliveCount((r) => isWolf(r)) > 1) { field = true; fieldMax = LIMITS.say; input.placeholder = t.packSayPlaceholder; }
        if (!s.table.events.some((e) => e.kind === 'signal' && e.round === s.day)) {
          for (const key of ['lead', 'lowkey']) chips.push(button('hr-wf-chipbtn', t[key === 'lead' ? 'signalLead' : 'signalLowkey'], () => act('signal', { key })));
        }
      } else if (here === 'guard') {
        hint = s.secret.lastGuard ? fill(t.pickGuardNot, { seat: name(s.secret.lastGuard) }) : t.pickGuard;
        extra.push(button('hr-wf-btn', t.guardNone, () => act('night_choice', { use: 'pass', target: null })));
      } else if (myRole() === 'seer' && nightOrder[cast] === 'seer' && checkedTonight()) {
        const c = s.secret.checks.find((x) => x.night === s.day && x.seer === ME());
        hint = fill(t.checkResult, { seat: name(c.target), result: c.wolf ? t.wolf : t.good });
      } else if (here === 'seer') hint = t.pickCheck;
      else if (here === 'witch') {
        const kill = s.secret.kill;
        const pot = s.secret.potions;
        const canSave = kill && pot.save && (kill !== ME() || s.day === 1);
        hint = `${kill && pot.save ? fill(t.victimTonight, { seat: name(kill) }) : t.noVictim} · ${fill(t.potionsLeft, { save: pot.save ? t.potionHave : t.potionGone, poison: pot.poison ? t.potionHave : t.potionGone })}`;
        if (poisoning) hint = t.usePoison;
        else {
          const save = button('hr-wf-btn hr-wf-btn--primary hr-wf-wide', t.useSave, () => { if (canSave) act('night_choice', { use: 'save', target: kill }); });
          if (!canSave) save.setAttribute('aria-disabled', 'true');
          const poison = button('hr-wf-btn', t.usePoison, () => { if (pot.poison) { poisoning = true; mark(); } });
          if (!pot.poison) poison.setAttribute('aria-disabled', 'true');
          extra.push(save, choiceRow([poison, button('hr-wf-btn', t.noPotion, () => act('night_choice', { use: 'pass', target: null }))]));
        }
      } else if (myRole() === 'villager') hint = `${t.villagerNight}。${t.villagerHint}`;
      else hint = t.nightWaitTag;
    } else if (stage === 'day' || stage === 'dawn') {
      const a = current(s);
      const mineNow = a?.seat === ME() && stage === 'day' && caughtUp();
      if (mineNow && a.kind === 'run') {
        hint = t.runAsk;
        extra.push(choiceRow([button('hr-wf-btn hr-wf-btn--primary', t.runYes, () => act('run', { join: true })), button('hr-wf-btn', t.runNo, () => act('run', { join: false }))]));
      } else if (mineNow && a.kind === 'choose') {
        const why = a.why;
        if (why === 'direction') {
          hint = t.pickDirection;
          const seats = SEATS();
          const at = seats.indexOf(ME());
          const next = (d) => { for (let k = 1; k < seats.length; k++) { const id = seats[(at + d * k + seats.length) % seats.length]; if (aliveNow(id)) return id; } return ME(); };
          extra.push(choiceRow([button('hr-wf-btn', fill(t.dirFrom, { seat: name(next(1)) }), () => act('choose', { target: null, dir: 1 })),
            button('hr-wf-btn', fill(t.dirFrom, { seat: name(next(-1)) }), () => act('choose', { target: null, dir: -1 }))]));
        } else {
          hint = t[{ shoot: 'pickShoot', claw: 'pickClaw', badge: 'pickBadge' }[why]];
          if (why === 'shoot') extra.push(button('hr-wf-btn', t.noShootBtn, () => act('choose', { target: null })));
          if (why === 'badge') extra.push(button('hr-wf-btn', t.tearBadgeBtn, () => act('choose', { target: null })));
        }
      } else if (!iAmAlive() && !(a?.seat === ME())) hint = t.dead;
      else {
        field = true;
        if (mineNow && a.kind === 'speak') hint = a.why === 'last' ? t.yourLastWords : a.why === 'campaign' || a.why === 'sheriffpk' ? t.yourCampaign : t.yourTurn;
        else {
          const order = s.step?.kind === 'speak' ? s.step.order : [];
          const left = a?.kind === 'speak' ? order.indexOf(ME()) - order.indexOf(a.seat) + (typing ? 1 : 0) : 0;
          hint = left > 0 ? fill(t.waitTurn, { n: left }) : '';
        }
        for (const text of quickLines()) chips.push(button('hr-wf-chipbtn', text, () => { input.value = text; notes.draft = input.value; saveNotes(); fitField(); mark(); input.focus(); }));
      }
      if (canExplode()) extra.push(button('hr-wf-btn hr-wf-danger', s0().secret.roles[ME()] === 'whitewolf' ? t.explodeWhite : t.explodeBtn, () => act('explode', {})));
      if (typing) extra.push(button('hr-wf-btn hr-wf-btn--link', t.nextSpeaker, () => { typing.at = typing.text.length; mark(); }));
    } else if (stage === 'vote') {
      hint = myTurn('vote') ? voteOpenText() : votedText();
      if (myTurn('vote')) extra.push(button('hr-wf-btn', t.abstain, () => act('vote', { target: null })));
    } else if (stage === 'end') {
      const next = ['seer', 'witch', 'wolf'].find((r) => r !== myRole()) || 'seer';
      extra.push(button('hr-wf-btn', fill(t.playAs, { role: roleName(next) }), () => { prefer = next; stage = 'back'; mark(); }));
    }
    const stalled = stalledCode();
    if (stalled && !game.locked) {
      hint = fill(stalled === 'waiting-answer' ? t.aiWaiting : t.aiStalled, { code: stalled });
      if (stalled !== 'waiting-answer') extra.push(button('hr-wf-btn hr-wf-wide', t.reloadBtn, () => location.reload()));
    }
    if (game.locked) {
      hint = lockText();
      extra.length = 0;
      chips.length = 0;
      extra.push(button('hr-wf-btn hr-wf-btn--primary hr-wf-wide', t.reloadBtn, () => location.reload()));
    } else if (turnStopped() && stage !== 'end') {
      // The status bar states why the turn stopped and offers Retry, Switch model and Skip;
      // a second line here would repeat it, and "no response" is wrong for most of those causes.
      hint = '';
    } else if (fellBack && Date.now() - fellBack.at < 5000 && stage !== 'end') hint = fellBack.seat ? fill(t.aiFallback, { seat: name(fellBack.seat) }) : t.aiFallbackAny;
    // One line always: whose turn is coming (or what to do), and the player's role and powers.
    const me = roleSummary();
    if (hint || me) {
      const row = el('div', 'hr-wf-statusrow');
      row.append(el('p', 'hr-wf-hint', hint), el('span', 'hr-wf-myrole', me));
      parts.push(row);
    }
    if (chips.length) { const row = el('div', 'hr-wf-chips'); row.append(...chips); parts.push(row); }
    opsTop.replaceChildren(...parts);
    fieldRow.hidden = !field;
    if (field) {
      if (document.activeElement !== input && input.value !== (notes.draft || '')) input.value = notes.draft || '';
      fitField();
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
    ops.classList.toggle('has-field-row', field && !turnFailed() && actions.children.length === 1);
  }
  function roleSummary() {
    if (['back', 'role', 'end'].includes(stage)) return '';
    const r = myRole();
    const pot = s0().secret.potions;
    return fill(t.roleLine, { role: roleName(r) }) + (r === 'witch' ? ' · ' + fill(t.potionsLeft, { save: pot.save ? t.potionHave : t.potionGone, poison: pot.poison ? t.potionHave : t.potionGone }) : '');
  }
  function advisorPanel() {
    const box = el('div', 'hr-wf-advisor');
    box.append(el('h3', '', advice?.busy ? `${t.advisorTitle} · ${t.advisorBusy}` : t.advisorTitle));
    if (advice?.out) {
      const o = advice.out;
      if (o.read) box.append(el('p', '', o.read));
      for (const x of o.suspects ?? []) {
        if (!SEATS().includes(x.seat)) continue;
        const li = el('p', 'hr-wf-advsus');
        li.append(el('b', '', name(x.seat)), el('span', '', x.why || ''));
        box.append(li);
      }
      if (o.tip) box.append(el('p', 'hr-wf-advtip', o.tip));
    } else if (advice?.failed) box.append(el('p', 'hr-wf-advfail', t.advisorFail));
    const ask = button('hr-wf-btn hr-wf-btn--link', advice?.out ? t.advisorAgain : t.advisorAsk, () => { if (!busy) askAdvisor(); });
    if (advice?.busy || busy) ask.setAttribute('aria-disabled', 'true');
    box.append(ask);
    return box;
  }
  const roleAliveCount = (pred) => SEATS().filter((id) => aliveNow(id) && pred(roleOf(id))).length;

  function quickLines() {
    const s = s0();
    const out = [];
    const wolfTag = SEATS().find((id) => notes.tags[id] === 'wolf' && aliveNow(id));
    const goodTag = SEATS().find((id) => notes.tags[id] === 'good' && aliveNow(id));
    out.push(wolfTag ? fill(t.chipWolf, { seat: name(wolfTag) }) : t.chipPlain1);
    out.push(goodTag ? fill(t.chipGood, { seat: name(goodTag) }) : t.chipPlain2);
    const last = myRole() === 'seer' ? s.secret.checks.filter((c) => c.seer === ME()).at(-1) : null;
    out.push(last ? fill(t.chipSeer, { seat: name(last.target), result: last.wolf ? t.wolf : t.good }) : t.chipPlain3);
    return out;
  }

  function chipRow(items, on, pick) {
    const row = el('div', 'hr-wf-chips');
    for (const [value, text] of items) {
      const b = button('hr-wf-chipbtn' + (on === value ? ' on' : ''), text, () => pick(value));
      b.setAttribute('aria-pressed', String(on === value));
      row.append(b);
    }
    return row;
  }
  function seatTable() {
    const box = el('div', 'hr-wf-seatmodels');
    box.setAttribute('aria-busy', String(modelsBusy));
    const head = el('div', 'hr-wf-seatmodels__head');
    head.append(el('p', 'hr-wf-castlabel', t.aiSeats), el('span', 'hr-wf-seatmodels__count', String(setup.players - 1)));
    const all = el('div', 'hr-wf-seatmodels__all');
    for (const [label, run] of [[t.followAll, () => seatRoster.clearSeatModels()], [t.shuffleModels, () => seatRoster.randomizeSeatModels()]]) {
      const b = button('hr-wf-btn hr-wf-seatmodels__btn', modelsBusy ? t.modelsSetting : label, () => allSeatModels(run));
      if (modelsBusy) b.setAttribute('aria-disabled', 'true');
      all.append(b);
    }
    box.append(head, all);
    if (modelsFailed) box.append(el('p', 'hr-wf-rule hr-wf-seatmodels__fail', t.modelsFailed));
    const list = el('ul', 'hr-wf-seatmodels__list');
    for (let i = 0; i < setup.players - 1; i++) {
      const m = seatModel(AI_CONTEXTS[i]);
      const li = el('li', '');
      const b = button('hr-wf-seatmodel', '', () => pickSeatModel(i, b));
      // Until the stage has answered for the seat, say so rather than "follows the chat model".
      const sub = m?.modelKnown === false ? t.seatLoading : !m?.modelId ? t.seatFollow : m.thinkingDepth ? fill(t.seatDepth, { depth: m.thinkingDepthLabel || m.thinkingDepth }) : '';
      const nameRow = el('span', 'hr-wf-seatmodel__name');
      nameRow.append(el('span', 'hr-wf-seatmodel__model', m?.modelName || ''));
      if (m?.modelLane) nameRow.append(el('span', 'hr-wf-seatmodel__lane', m.modelLane));
      const text = el('span', 'hr-wf-seatmodel__text');
      text.append(nameRow);
      if (sub) text.append(el('span', 'hr-wf-seatmodel__sub', sub));
      b.append(el('span', 'hr-wf-seatmodel__no', fill(t.aiSeatNo, { n: i + 1 })), text);
      b.setAttribute('aria-label', [fill(t.seatModelTitle, { n: i + 1 }), m?.modelName, m?.modelLane, sub].filter(Boolean).join('，'));
      if (modelsBusy) b.setAttribute('aria-disabled', 'true');
      li.append(b);
      list.append(li);
    }
    box.append(list, el('p', 'hr-wf-rule', t.seatsNote));
    return box;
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
      const flip = button('hr-wf-btn hr-wf-btn--primary hr-wf-main-btn', t.cardBack, deal);
      const b = boardOf(setup.players, setup.level);
      if (prefer !== 'random' && !b[prefer]) prefer = 'random';
      info.append(el('p', 'hr-wf-castlabel', t.setupPlayers),
        chipRow(SIZES.map((n) => [n, String(n)]), setup.players, (n) => { setup.players = n; if (!BOARDS[n][setup.level]) setup.level = levelsFor(n).includes('standard') ? 'standard' : levelsFor(n)[0]; mark(); }),
        el('p', 'hr-wf-castlabel', t.setupLevel),
        chipRow(levelsFor(setup.players).map((l) => [l, t['level' + cap(l)]]), setup.level, (l) => { setup.level = l; mark(); }),
        el('p', 'hr-wf-lineup', fill(t.lineup, { n: setup.players, list: lineup(setup.players, setup.level) })),
        el('p', 'hr-wf-rule', winRule(setup.players) + (hasSheriff(setup.players) ? ' ' + t.sheriffRule : '')));
      const toggles = el('div', 'hr-wf-chips');
      for (const [k, label] of [['advisor', t.setupAdvisor]]) {
        const b = button('hr-wf-chipbtn' + (setup[k] ? ' on' : ''), `${setup[k] ? '✓ ' : ''}${label}`, () => { setup[k] = !setup[k]; mark(); });
        b.setAttribute('aria-pressed', String(!!setup[k]));
        toggles.append(b);
      }
      info.append(toggles, seatTable());
      const pick = button('hr-wf-btn hr-wf-btn--link', fill(t.rolePick, { role: prefer === 'random' ? t.roleRandom : roleName(prefer) }), () => { pickerOpen = !pickerOpen; mark(); });
      pick.setAttribute('aria-expanded', String(pickerOpen));
      info.append(pick, button('hr-wf-btn hr-wf-btn--link', `${t.savesBtn} ›`, () => openSaves()));
      if (pickerOpen) {
        info.append(chipRow([['random', t.roleRandom], ...ROLE_ORDER.filter((r) => b[r]).map((r) => [r, roleName(r)])], prefer, (r) => { prefer = r; pickerOpen = false; mark(); }));
      }
      if (game.locked) {
        flip.setAttribute('aria-disabled', 'true');
        foot.append(el('p', 'hr-wf-rule', lockText()), button('hr-wf-btn hr-wf-wide', t.reloadBtn, () => location.reload()));
      }
      foot.append(flip);
      card.addEventListener('click', deal);
    } else {
      const r = myRole();
      const pic = el('div', 'hr-wf-card__art');
      pic.style.setProperty('--art', artUrl('role-' + r));
      card.append(pic, el('small', '', t.youAre), el('strong', isWolf(r) ? 'wolf' : '', `【${roleName(r)}】`), el('p', '', t[abilityKey(r)]),
        el('p', 'goal', isWolf(r) ? t.goalWolf : t.goalGood), el('p', 'youplay', fill(t.yourSeat, { n: no(ME()) })));
      // The player's seat has a persona too, so the AI seats cannot tell who is human.
      const mine = persona(ME());
      if (mine) card.append(el('p', 'youplay', fill(t.youPlay, { name: mine[0] })), el('p', 'goal', mine[1]));
      const list = el('ul', 'hr-wf-cast');
      for (const id of SEATS().filter((x) => x !== ME())) {
        const pp = persona(id);
        const li = el('li', '');
        li.append(el('b', '', `${no(id)} ${pp[0]}`), el('span', '', pp[1]));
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
    head.hidden = board.hidden = false;
    root.classList.toggle('is-night', stage === 'night');
    root.dataset.stage = stage;
    root.dataset.layout = layout;
    if (stage !== 'back') loadNotes();
    const fk = document.activeElement?.dataset?.fk;
    paintHead();
    paintSteps();
    paintSeats();
    paintCentre();
    paintOps();
    paintSide();
    paintPerson();
    paintIntro();
    if (fk) root.querySelector(`[data-fk="${fk}"]`)?.focus();
    requestAnimationFrame(() => { paintArrows(); if (stage !== 'end') follow(); });
  }

  // ---- "my role": the player's card, the rules and what only they know, any time in a match
  function openMine() {
    peekFrom = document.activeElement;
    const s = s0();
    const r = myRole();
    const box = el('section', 'hr-wf-sheet hr-wf-mine');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t.rulesTitle);
    const body = el('div', 'hr-wf-minebody');
    body.append(el('h2', '', t.rulesTitle), el('strong', isWolf(r) ? 'wolf' : '', `${t.youAre}【${roleName(r)}】`),
      el('p', '', t[abilityKey(r)]), el('p', 'goal', isWolf(r) ? t.goalWolf : t.goalGood),
      el('p', '', fill(t.lineup, { n: s.n, list: lineup(s.n, s.level) })), el('p', 'goal', winRule(s.n)), el('p', 'goal', t.rulesDetail));
    if (persona(ME())) body.append(el('p', '', fill(t.youPlay, { name: persona(ME())[0] })), el('p', 'goal', persona(ME())[1]));
    if (r === 'witch') {
      const pot = s.secret.potions;
      body.append(el('p', '', fill(t.potionsLeft, { save: pot.save ? t.potionHave : t.potionGone, poison: pot.poison ? t.potionHave : t.potionGone })));
    }
    if (r === 'seer') for (const c of s.secret.checks.filter((x) => x.seer === ME())) body.append(el('p', '', fill(t.checkResult, { seat: who(c.target), result: c.wolf ? t.wolf : t.good })));
    if (isWolf(r)) body.append(el('p', '', `${t.teammate}：${SEATS().filter((id) => id !== ME() && isWolf(roleOf(id))).map((id) => `${who(id)}（${roleName(roleOf(id))}）`).join(t.listSep)}`));
    const close = button('hr-wf-close', '×', closePeek);
    close.setAttribute('aria-label', t.close);
    box.append(close, body);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePeek(); } });
    shade.replaceChildren(box);
    shade.hidden = false;
    close.focus();
  }

  // ---- the review: every role, each night's actions and each vote, opened at the end
  function openReview() {
    peekFrom = document.activeElement;
    const s = s0();
    const box = el('section', 'hr-wf-sheet');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t.reviewBtn);
    const list = el('ol', 'hr-wf-peek');
    list.append(el('li', 'head', t.reviewRoles));
    for (const id of SEATS()) {
      const li = el('li', '');
      const extra = [roleName(roleOf(id)), modelOf(id)].filter(Boolean).join(' · ');
      li.append(el('small', '', `${no(id)} ${who(id)}`), el('span', '', extra));
      list.append(li);
    }
    for (let d = 1; d <= s.day; d++) {
      const n = (s.log ?? []).find((x) => x.night === d);
      if (n) {
        list.append(el('li', 'head', fill(t.nightOf, { n: d })));
        const parts = [];
        if (n.guard) parts.push(fill(t.rvGuard, { seat: name(n.guard) }));
        if (n.kill) parts.push(fill(t.rvKill, { seat: name(n.kill) }) + (n.saved ? t.rvSaved : ''));
        if (n.poison) parts.push(fill(t.rvPoison, { seat: name(n.poison) }));
        if (n.check) parts.push(fill(t.rvCheck, { seat: name(n.check.target), result: n.check.wolf ? t.wolf : t.good }));
        parts.push(n.died.length ? fill(t.rvDied, { list: n.died.map(name).join(t.listSep) }) : t.dawnNone);
        for (const p of parts) list.append(el('li', '', p));
      }
      const rs = (s.votes ?? []).filter((v) => v.day === d);
      if (rs.length) list.append(el('li', 'head', fill(t.dayOf, { n: d })));
      for (const v of rs) {
        const seat = (k) => SEATS()[k - 1];
        const head = v.why === 'sheriff' || v.why === 'sheriffpk' ? (v.out ? fill(t.sheriffElected, { seat: name(seat(v.out)) }) : t.badgeLost)
          : v.out ? fill(t.exiled, { seat: name(seat(v.out)), n: v.ballots.filter((b) => b[1] === v.out).length }) : t.tie;
        const ballots = v.ballots.map(([a, b]) => `${a}→${b || t.abstainShort}`).join(t.listSep);
        list.append(el('li', '', `${head} · ${ballots}`));
      }
    }
    const close = button('hr-wf-close', '×', closePeek);
    close.setAttribute('aria-label', t.close);
    box.append(close, el('h2', 'hr-wf-sheettitle', t.reviewBtn), list);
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
  function closePeek() { removeSaves?.(); removeSaves = null; shade.hidden = true; peekFrom?.focus?.(); mark(); }

  // ---- saves: the save panel of community/game-turn-ux in the shared sheet. A save is named
  // by its day and whether it is day or night, the end, or not started yet. The name follows the
  // game state, which can be a step ahead of the screen while a night plays out.
  let removeSaves = null;
  function saveLabel(s) {
    if (s.phase === 'night') return fill(t.saveNightLabel, { n: s.day });
    if (s.phase === 'day') return fill(t.saveDayLabel, { n: s.day });
    if (s.phase === 'end') return fill(t.saveEndLabel, { n: s.day });
    return t.saveLobbyLabel;
  }
  function openSaves() {
    if (!game.slots) return;
    peekFrom = document.activeElement;
    removeSaves?.();
    const box = el('section', 'hr-wf-sheet hr-wf-saves');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t.savesBtn);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePeek(); } });
    shade.replaceChildren(box);
    shade.hidden = false;
    removeSaves = turnUx.renderSlots(box, { onClose: closePeek });
    box.querySelector('button')?.focus();
    mark();
  }
  function paintPeek() {
    const s = s0();
    const box = el('section', 'hr-wf-sheet');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', fill(t.peekAll, { n: SEATS().length - 1 }));
    const tabs = el('div', 'hr-wf-tabs'); tabs.setAttribute('role', 'tablist');
    for (const id of SEATS().filter((x) => x !== ME())) {
      const b = button('hr-wf-tab', `${no(id)} ${who(id)} · ${roleName(roleOf(id))}`, () => { peekSeat = id; paintPeek(); shade.querySelector('[aria-selected="true"]')?.focus(); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(id === peekSeat));
      tabs.append(b);
    }
    const seat = s.table.seats.find((x) => x.seatId === peekSeat);
    const list = el('ol', 'hr-wf-peek');
    let lastHead = '';
    for (const e of s.table.events) {
      const mine = e.channel === 'private:' + peekSeat || (e.channel === 'wolves' && seat.channels.includes('wolves') && (e.speaker === peekSeat || e.kind !== 'chat'));
      // The pack line and the signals are written for the models; the tab already names the role.
      if (!mine || !e.text || e.action?.kind === 'pack') continue;
      const head = fill(e.phase === 'night' || e.phase === 'deal' ? t.peekNight : t.peekDay, { n: e.round });
      if (head !== lastHead) { list.append(el('li', 'head', head)); lastHead = head; }
      const kind = e.channel === 'wolves' ? t.peekPack : e.kind === 'thought' ? t.peekThought : t.peekIntel;
      const line = e.kind === 'thought' ? e.text : (logLine(e)?.text ?? e.text);
      const li = el('li', '');
      li.append(el('small', '', kind), el('span', '', line));
      list.append(li);
    }
    if (!list.childElementCount) list.append(el('li', 'empty', t.peekEmpty));
    const close = button('hr-wf-close', '×', closePeek);
    close.setAttribute('aria-label', t.close);
    box.append(close, el('h2', 'hr-wf-sheettitle', fill(t.peekAll, { n: SEATS().length - 1 })), tabs, list);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePeek(); } });
    shade.replaceChildren(box);
  }

  // ---- lifecycle
  let clock = null, resized = null;
  const startClock = () => { if (!clock) clock = setInterval(tick, 50); };
  const stopClock = () => { if (clock) { clearInterval(clock); clock = null; } };
  const mount = async () => { booted = true; void loadArt(); measure(); if (!resized) { resized = new ResizeObserver(measure); resized.observe(main); } startClock(); dirty = dirtyLog = false; paint(); };
  const barrier = createBarrier({
    sdk, game, root, needs: [], mount,
    unmount: () => { booted = false; stopClock(); gen++; },
    onNewGame: () => { game.save.startNew(seed()); stage = 'back'; prefer = 'random'; seatKey = ''; mark(); },
  });
  sdk.on('dispose', () => { booted = false; stopClock(); barrier.dispose(); sound.close(); });
  const fine = !!globalThis.matchMedia?.('(pointer: fine)').matches;
  hud = createGameHud({
    container: root, barrier, sdk, locale: lang, field: main, title: t.brand,
    buttons: { settings: fine },
    components: COMPONENTS.map(({ id, key }) => ({ id, name: names[key], role: t.compRole[id] })),
    audio: { muted, onToggle: (on) => { muted = on; try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* private mode */ } } },
    settingsAction: { onClick: () => vi?.openSettings() },
  });
  sdk.on('dispose', () => hud.destroy());

  const ACTIONS = {
    confirm: { type: 'button', label: t.actConfirm, keys: ['Enter', 'Space'] },
    abstain: { type: 'button', label: t.actAbstain, keys: ['Digit0'] },
    next: { type: 'button', label: t.actNext, keys: ['KeyN'] },
    ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['seat' + (i + 1), { type: 'button', label: fill(t.actSeat, { n: i + 1 }), keys: ['Digit' + (i + 1)] }])),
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
    if (e.action.startsWith('seat')) { const id = SEATS()[Number(e.action.slice(4)) - 1]; if (id) tapSeat(id); }
  });
  game.on('state:change', (e) => {
    if (e.reason === 'restore') { resume(); return; }
    mark();
  });
  new MutationObserver(() => mark()).observe(main, { attributes: true, attributeFilter: ['inert'] });

  // A restored match picks up at its phase; what was already said is shown in full.
  function resume() {
    const s = s0();
    typing = null; aliveView = null; target = null; seatKey = '';
    shownSeq = s.table.events.at(-1)?.seq ?? 0;
    if (s.phase === 'lobby') stage = 'back';
    else if (s.phase === 'night') startNight();
    else if (s.phase === 'day') { if (s.step?.kind === 'vote') startVote(); else stage = 'day'; }
    else stage = 'end';
    turnUx.refresh();
    loadNotes();
    input.value = notes.draft || '';
    mark();
  }

  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (!restored && !barrier.restoreOffered && game.save.startNew(seed()) === false) barrier.offerRestore();
  if (restored) resume();
  await game.turn.resume().catch(() => null);
  turnUx.refresh();
  await mount();
  barrier.mounted();
}
