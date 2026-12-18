// AI Roulette: the page around the rules. The table is on screen from the first frame,
// three players already seated; community/ai-player-roster runs the table setup panel (a
// context per AI seat, so each seat can run its own model). While an AI decides, the
// player has something to do: heckle it, or call the shot when only watching. Bot turns go
// through one async seam, botMove(): the only place that changes when the AI turn is wired.
import { roulette, safeMove, matchTitles, topQuote, SEATS, CONTEXT, RULES, STYLE_PLAY } from './rules.mjs';
import { ROULETTE_UI, rouletteLocale, fill } from './copy.mjs';
import css from './style.mjs';

const COMPONENTS = [
  { id: 'community/ai-player-roster', key: 'ai-player-roster' },
  { id: 'community/virtual-input', key: 'virtual-input' },
  { id: 'official/game-core', key: 'game-core' },
  { id: 'community/game-hud-kit', key: 'game-hud-kit' },
  { id: 'community/game-barrier', key: 'game-barrier' },
];
const NAMES = {
  'zh-Hant': { 'ai-player-roster': 'AI 玩家席位', 'virtual-input': '虛擬輸入', 'game-core': '遊戲核心', 'game-hud-kit': '遊戲頂欄工具組', 'game-barrier': '遊戲防護層' },
  'zh-Hans': { 'ai-player-roster': 'AI 玩家席位', 'virtual-input': '虚拟输入', 'game-core': '游戏核心', 'game-hud-kit': '游戏顶栏工具组', 'game-barrier': '游戏防护层' },
  en: { 'ai-player-roster': 'AI player roster', 'virtual-input': 'Virtual input', 'game-core': 'Game core', 'game-hud-kit': 'Game HUD kit', 'game-barrier': 'Game barrier' },
  ja: { 'ai-player-roster': 'AI プレイヤー席', 'virtual-input': 'バーチャル入力', 'game-core': 'ゲームコア', 'game-hud-kit': 'ゲーム HUD キット', 'game-barrier': 'ゲームバリア' },
  ko: { 'ai-player-roster': 'AI 플레이어 좌석', 'virtual-input': '가상 입력', 'game-core': '게임 코어', 'game-hud-kit': '게임 HUD 키트', 'game-barrier': '게임 배리어' },
};
// Persona id -> [style label, opening taunt, thinking line] copy keys.
const STYLES = {
  counter: ['styleCounter', 'tauntCounter', 'hesitateCounter'],
  gambler: ['styleGambler', 'tauntGambler', 'hesitateGambler'],
  bluffer: ['styleBluffer', 'tauntBluffer', 'hesitateBluffer'],
};
const TITLE_KEY = { bigMouth: 'titleBigMouth', gambler: 'titleGambler', lucky: 'titleLucky', sharpshooter: 'titleSharpshooter',
  survivor: 'titleSurvivor', cautious: 'titleCautious', steady: 'titleSteady' };
const MUTE_KEY = 'roulette:muted';
const LOAD_MS = 1200, BUBBLE_MS = 1100, THINK_MS = 1100, FLASH_MS = 320, CHATTER_MAX = 30;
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
const HEART = (full) => svg(`<path d="M10 17s-6.5-4.1-6.5-8.6A3.6 3.6 0 0 1 10 6a3.6 3.6 0 0 1 6.5 2.4C16.5 12.9 10 17 10 17z" fill="${full ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6"/>`);
// One shape set everywhere: live = filled ring, blank = hollow ring. Shape carries the meaning, not colour.
const shell = (kind) => svg(kind === 'live'
  ? '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="10" cy="10" r="5.5" fill="currentColor"/>'
  : '<circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/>');
const shellsRow = (list) => {
  const row = el('span', 'hr-rl-shells');
  for (const k of list) { const s = shell(k); if (k === 'live') s.classList.add('live'); row.append(s); }
  return row;
};

/** Tiny synthesized sounds, so the card needs no audio files. */
function blips() {
  let ctx = null;
  const tone = (freq, ms, type = 'sine', gain = 0.06) => {
    try {
      ctx ||= new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + ms / 1000);
    } catch { /* no audio on this device */ }
  };
  const SOUND = {
    'trigger:live': () => { tone(90, 260, 'square', 0.09); tone(55, 380, 'sawtooth', 0.05); },
    'trigger:blank': () => tone(1400, 50, 'square', 0.03),
    'cylinder:spin': () => { for (let i = 0; i < 4; i++) setTimeout(() => tone(260 + i * 40, 40, 'triangle', 0.04), i * 70); },
    'player:combo': () => { tone(660, 90, 'triangle'); setTimeout(() => tone(880, 120, 'triangle'), 90); },
    'chatter:send': () => tone(740, 40, 'sine', 0.03),
    'match:end': () => tone(520, 320, 'triangle'),
  };
  return {
    play(name) { SOUND[name]?.(); },
    close() { try { ctx?.close(); } catch { /* already closed */ } },
  };
}

export async function play(sdk, manifest) {
  const lang = rouletteLocale(sdk.user?.get?.()?.locale);
  const t = ROULETTE_UI[lang];
  sdk.stage.open('full');

  const root = el('div', 'hr-card-roulette');
  root.lang = lang;
  const main = el('div', 'hr-rl-main');
  const loading = el('div', 'hr-rl-loading', '…');
  const table = el('section', 'hr-rl-table');
  const seatsRow = el('div', 'hr-rl-seats');
  const centre = el('div', 'hr-rl-centre');
  const bubble = el('div', 'hr-rl-bubble');
  bubble.setAttribute('aria-live', 'polite');
  const mag = el('div', 'hr-rl-mag');
  centre.append(mag, bubble);
  const actions = el('div', 'hr-rl-actions');
  table.append(seatsRow, centre, actions);
  // The setup panel keeps the roster mounted while hidden: unmounting it would dispose its state.
  const sheet = el('div', 'hr-rl-shade');
  const sheetBox = el('section', 'hr-rl-sheet');
  sheetBox.setAttribute('role', 'dialog');
  sheetBox.setAttribute('aria-modal', 'true');
  sheetBox.setAttribute('aria-label', t.tableSetup);
  const rosterHost = el('div', 'hr-rl-roster');
  // Seats follow the card's model until the player asks for a mix: the choice, and what it
  // costs, stays theirs. The names land on the seat cards right away.
  const mixBtn = button('hr-rl-btn', '', () => void mixModels());
  const sheetBody = el('div', 'hr-rl-sheet__body');
  sheetBody.append(mixBtn, rosterHost);
  const sheetDone = button('hr-rl-btn hr-rl-btn--primary', '', () => start());
  sheetBox.append(sheetBody, sheetDone);
  sheet.append(sheetBox);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
  const shade = el('div', 'hr-rl-shade');
  sheet.hidden = shade.hidden = table.hidden = true;
  main.append(loading, table, sheet, shade);
  root.append(el('style', '', css), main);
  sdk.stage.el().replaceChildren(root);

  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }, { createVirtualInput, keyLabel }, { createGameHud }, { createRoster }] =
    await Promise.all(['core', 'barrier', 'virtual-input', 'game-hud-kit', 'ai-player-roster'].map(load));
  const seed = () => 'roulette:' + Date.now();
  const game = core.createGame(roulette, sdk, { assetManifest: manifest, seed: seed() });

  // ---- view state that is not game state
  const sound = blips();
  let muted = (() => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } })();
  const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let target = null;           // the seat the player aims at
  let flash = {};              // seat id -> 'hit' | 'blank', for FLASH_MS
  let say = null;              // { who, text } in the bubble row
  let mine = null;             // the player's own heckle, shown on their seat
  let chatter = '';            // the latest heckle, handed to the next AI turn
  let guess = null;            // 'live' | 'blank' for the shot being decided
  let guessLog = { right: 0, total: 0, streak: 0 };
  let overlay = null;          // 'load' | 'load-wait' | null; the result is drawn from state
  let roundPause = false;      // watching: every round after the first ends paused
  let autoplay = true, stepOnce = false, settingsOpen = false, sheetOpen = false, booted = false;
  let thinking = null, gen = 0, timer = null, busy = false, queuedAt = null, loadTimer = null, bubbleTimer = null, flashTimer = null;
  const keys = {};             // action -> first bound key, for keycaps
  const juice = (name) => { if (!muted) sound.play(name); }; // the hook point for sound and effects

  const seatOf = (s, id) => s.seats.find((x) => x.id === id);
  const human = (s) => s.seats.find((x) => x.kind === 'human');
  const watching = (s) => s.spectating || !human(s) || human(s).hp <= 0;
  const label = (x) => (x.kind === 'human' ? t.you : fill(t.seatNo, { n: SEATS.indexOf(x.id) + 1 }));
  const nameOf = (x) => (x.kind === 'human' ? t.you : x.model || label(x));
  const styleId = (persona) => Object.keys(STYLES).find((id) => t[STYLES[id][0]] === persona) || 'counter';
  const odds = (s) => {
    const left = s.chamber.length;
    return left ? Math.round(((s.loaded.live - s.fired.live) / left) * 100) : 0;
  };

  // ---- the table before the first shot: the roster's seats, drawn as table seats
  const roster = createRoster({
    sdk, locale: lang, minPlayers: 2, maxPlayers: 4, defaultActiveBots: 2,
    slots: SEATS.map((id, i) => ({ seatId: id, contextId: CONTEXT[id], allowHuman: i === 0 })),
    personas: Object.entries(STYLES).map(([id, [key]]) => ({ id, label: t[key], promptVars: { style: id } })),
    onChange: () => { if (game.state.phase === 'lobby') paint(); },
  });
  void roster.mount(rosterHost);
  const prepSeats = () => roster.getState().seats.filter((x) => x.kind !== 'empty');
  let mixing = false;
  async function mixModels() {
    if (mixing) return;
    const bots = roster.getState().seats.filter((x) => x.kind === 'bot');
    if (!bots.length) return;
    mixing = true;
    mixBtn.setAttribute('aria-disabled', 'true');
    try {
      const list = await roster.listModels(bots[0].seatId);
      const groups = (list.ok ? list.groups : []).map((g) => g.models.filter((m) => !m.disabled)).filter((g) => g.length);
      // One model from each series first, then the rest, so neighbours differ as much as the catalogue allows.
      const order = [...groups.map((g) => g[0]), ...groups.flatMap((g) => g.slice(1))];
      if (order.length >= 2) {
        for (const [i, x] of bots.entries()) await roster.setSeatModel(x.seatId, order[i % order.length].id);
      }
    } finally {
      mixing = false;
      mixBtn.removeAttribute('aria-disabled');
      paint();
    }
  }
  function openSheet() {
    sheetOpen = true;
    sheetDone.textContent = t.startGame;
    mixBtn.textContent = t.mixModels;
    sheet.hidden = false;
    (sheetBox.querySelector('button') || sheetDone).focus({ preventScroll: true });
    schedule();
  }
  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sheet.hidden = true;
    paint();
    schedule();
  }
  function start() {
    const st = roster.getState();
    const seats = st.seats.filter((x) => x.kind !== 'empty');
    if (seats.length < 2) return;
    const style = (id) => t[STYLES[id]?.[0]] || '';
    sheetOpen = false;
    sheet.hidden = true;
    deal(seats.map((x) => (x.kind === 'human'
      ? { id: x.seatId, kind: 'human' }
      : { id: x.seatId, kind: 'bot', model: String(x.modelName || '').slice(0, 80), persona: style(x.personaId).slice(0, 40) })), st.spectating);
  }
  function deal(seats, spectating) {
    guessLog = { right: 0, total: 0, streak: 0 };
    const r = game.dispatch('deal', { seats, spectating }, { source: 'player' });
    if (r.ok) hud.hideTip();
  }

  // ---- drawing
  function seatCard(x, s, { prep = false } = {}) {
    const card = el('button', 'hr-rl-seat');
    card.type = 'button';
    card.dataset.seat = x.id;
    const out = !prep && x.hp <= 0;
    const me = !prep && human(s);
    const canAim = !prep && me && s.current === me.id && s.phase === 'turn' && !blockedNow();
    const isTarget = canAim && target === x.id && x.id !== me.id;
    card.classList.toggle('turn', !prep && s.phase === 'turn' && s.current === x.id && !out);
    card.classList.toggle('target', !!isTarget);
    card.classList.toggle('out', out);
    if (flash[x.id]) card.classList.add(flash[x.id]);
    const top = el('span', 'hr-rl-seat__top');
    top.append(el('span', 'hr-rl-num', String(SEATS.indexOf(x.id) + 1)));
    let badge = null;
    if (flash[x.id] === 'hit') badge = el('span', 'hr-rl-badge', '−1');
    else if (flash[x.id] === 'blank') badge = el('span', 'hr-rl-badge', t.blankShell);
    else if (out) badge = el('span', 'hr-rl-badge', t.eliminated);
    else if (isTarget) badge = el('span', 'hr-rl-badge', t.targetBadge);
    else if (thinking === x.id) { badge = el('span', 'hr-rl-dots'); badge.append(el('i'), el('i'), el('i')); }
    if (badge) top.append(badge);
    card.append(top, el('span', 'hr-rl-model', nameOf(x)));
    if (x.persona) card.append(el('span', 'hr-rl-style', x.persona));
    const hp = prep ? RULES.hearts : Math.max(0, x.hp);
    const hearts = el('span', 'hr-rl-hearts');
    hearts.setAttribute('role', 'img');
    hearts.setAttribute('aria-label', fill(t.hearts, { n: hp, max: RULES.hearts }));
    for (let i = 0; i < RULES.hearts; i++) hearts.append(HEART(i < hp));
    const foot = el('span', 'hr-rl-seat__foot');
    foot.append(hearts);
    // A line on the seat: the opening taunt before the match, what a deciding AI is doing,
    // the player's heckle. A fixed-height slot keeps every seat card steady across states.
    const line = prep ? (x.kind === 'bot' ? t[STYLES[styleId(x.persona)][1]] : '')
      : thinking === x.id ? t[STYLES[styleId(x.persona)][2]]
        : x.kind === 'human' && mine ? mine : '';
    const saySlot = el('span', 'hr-rl-say-slot');
    const sayPill = el('span', 'hr-rl-say' + (line ? '' : ' empty'));
    if (line) sayPill.append(el('span', 'hr-rl-say__text', line));
    saySlot.append(sayPill);
    foot.append(saySlot);
    card.append(foot);
    if (prep) {
      card.addEventListener('click', () => openSheet());
      card.setAttribute('aria-haspopup', 'dialog');
    } else {
      const aimable = canAim && !out && x.id !== me.id;
      if (!aimable) card.setAttribute('aria-disabled', 'true');
      card.addEventListener('click', () => { if (aimable) { target = x.id; paint(); } });
    }
    return card;
  }

  function drawSeats(s, prep) {
    const list = prep
      ? prepSeats().map((x) => ({ id: x.seatId, kind: x.kind, model: x.kind === 'bot' ? x.modelName || '' : '',
        persona: x.kind === 'bot' ? t[STYLES[x.personaId]?.[0]] || '' : '' }))
      : s.seats;
    seatsRow.classList.toggle('four', list.length + (prep && list.length < 4 ? 1 : 0) >= 4);
    seatsRow.style.setProperty('--n', String(Math.min(3, list.length + (prep && list.length < 4 ? 1 : 0))));
    const focused = document.activeElement?.dataset?.seat;
    const cards = list.map((x) => seatCard(x, s, { prep }));
    if (prep && list.length < 4) {
      const add = button('hr-rl-seat hr-rl-seat--add', '', () => openSheet());
      add.dataset.seat = 'add';
      add.append(el('span', 'hr-rl-plus', '+'), el('span', 'hr-rl-style', t.tableSetup));
      cards.push(add);
    }
    seatsRow.replaceChildren(...cards);
    if (focused) seatsRow.querySelector(`[data-seat="${focused}"]`)?.focus({ preventScroll: true });
  }

  function drawMag(s, prep) {
    const loaded = prep ? { live: RULES.firstLoad[0], blank: RULES.firstLoad[1] } : s.loaded;
    const revealed = prep ? [] : s.revealed ?? [];
    const n = loaded.live + loaded.blank;
    const shown = revealed.length;
    const step = 360 / n;
    const drum = svg('', 108);
    drum.classList.add('drum');
    if (thinking) drum.classList.add('sway');
    let inner = `<circle cx="54" cy="54" r="50" fill="none" stroke="var(--chat-border,#333)" stroke-width="2"/><g class="spin" style="transform:rotate(${-shown * step}deg);transform-origin:54px 54px">`;
    for (let i = 0; i < n; i++) {
      const a = (i * step - 90) * Math.PI / 180;
      const x = (54 + 34 * Math.cos(a)).toFixed(1), y = (54 + 34 * Math.sin(a)).toFixed(1);
      const k = i < shown ? (revealed[i] === 1 ? 'live' : 'blank') : 'unknown';
      if (k === 'live') inner += `<circle cx="${x}" cy="${y}" r="10" fill="none" stroke="var(--chat-danger,#e5484d)" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="7" fill="var(--chat-danger,#e5484d)"/>`;
      else if (k === 'blank') inner += `<circle cx="${x}" cy="${y}" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>`;
      else inner += `<circle cx="${x}" cy="${y}" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 3" opacity=".75"/>`;
    }
    inner += '</g><path d="M54 2l7 10H47z" fill="var(--chat-accent,#ff6d97)"/>';
    drum.innerHTML = inner;
    const left = n - shown;
    const remLive = loaded.live - (prep ? 0 : s.fired.live), remBlank = loaded.blank - (prep ? 0 : s.fired.blank);
    const p = left ? Math.round((remLive / left) * 100) : 0;
    const lines = el('div', 'hr-rl-mag__lines');
    lines.append(el('b', '', fill(t.phaseRound, { round: prep ? 1 : s.round, left })));
    const rest = el('div', '', t.remainingLabel + ' ');
    rest.append(shellsRow(['live']), ` ${t.liveShell} ${remLive}　`, shellsRow(['blank']), ` ${t.blankShell} ${remBlank}`);
    lines.append(rest);
    if (shown) {
      const fired = el('div', '', t.firedLabel + ' ');
      fired.append(shellsRow(revealed.map((v) => (v === 1 ? 'live' : 'blank'))));
      lines.append(fired);
    }
    const meter = el('div', 'hr-rl-odds');
    meter.dataset.level = p >= 100 ? 'certain' : p > 50 ? 'high' : 'normal';
    const bar = el('span', 'hr-rl-odds__bar');
    const fillBar = el('i');
    fillBar.style.width = p + '%';
    bar.append(fillBar);
    meter.append(el('span', 'hr-rl-odds__text', fill(t.oddsLine, { p })), bar);
    lines.append(meter);
    mag.setAttribute('aria-label', fill(t.chamberSummary, { firedLive: loaded.live - remLive, firedBlank: loaded.blank - remBlank, left, live: remLive, blank: remBlank }));
    mag.replaceChildren(drum, lines);
  }

  function shotLine(s, sh) {
    const by = seatOf(s, sh.by), at = seatOf(s, sh.at);
    if (!by || !at) return null;
    const self = sh.by === sh.at;
    const outcome = sh.live
      ? fill(self ? t.shotLiveSelf : t.shotLiveTarget, { actor: label(by), target: label(at) })
      : fill(self ? t.shotBlankSelf : t.shotBlankTarget, { actor: label(by) });
    return {
      who: sh.quip ? `${label(by)} · ${nameOf(by)}` : label(by),
      text: sh.quip ? `${sh.quip} — ${outcome}` : outcome,
      rawQuip: sh.quip || '',
      outcome,
    };
  }

  function drawBubble(s, prep) {
    const isFallback = !!(say?.fallback && !prep && !roundPause);
    bubble.classList.toggle('fallback', isFallback);
    bubble.classList.toggle('is-prep', prep);
    if (prep) {
      bubble.replaceChildren(el('span', 'hr-rl-bubble__text', t.lobbyHint));
      return;
    }
    const list = el('ol', 'hr-rl-feed');
    const shots = s.shots || [];
    for (const sh of shots) {
      const entry = shotLine(s, sh);
      if (!entry) continue;
      const li = el('li', 'hr-rl-feed__item');
      li.append(el('span', 'hr-rl-bubble__who', entry.who), el('span', 'hr-rl-bubble__text', entry.text));
      list.append(li);
    }
    const lastShot = shots.length ? shotLine(s, shots.at(-1)) : null;
    const extra = roundPause ? { who: null, text: t.roundPaused, fallback: false }
      : say && (!lastShot || say.fallback || (say.text !== lastShot.rawQuip && say.text !== lastShot.outcome))
        ? say : null;
    if (extra?.text) {
      const li = el('li', 'hr-rl-feed__item is-latest' + (extra.fallback ? ' is-fallback' : ''));
      if (extra.who) li.append(el('span', 'hr-rl-bubble__who', extra.who));
      li.append(el('span', 'hr-rl-bubble__text', extra.text));
      list.append(li);
    } else if (list.children.length) {
      list.children[list.children.length - 1].classList.add('is-latest');
    }
    if (!list.children.length) {
      const cur = seatOf(s, s.current);
      const curText = cur?.kind === 'human' ? t.yourTurn : cur ? fill(t.botThinking, { name: nameOf(cur) }) : '';
      if (curText) {
        const li = el('li', 'hr-rl-feed__item is-latest');
        li.append(el('span', 'hr-rl-bubble__text', curText));
        list.append(li);
      }
    }
    bubble.replaceChildren(list);
    bubble.scrollTop = bubble.scrollHeight;
    if (centre.scrollHeight > centre.clientHeight) centre.scrollTop = centre.scrollHeight;
  }

  const keycap = (action) => (keys[action] ? el('span', 'hr-rl-key', keyLabel(keys[action])) : null);
  const withKey = (b, action) => { const k = keycap(action); if (k) b.append(k); return b; };

  function drawPrepActions() {
    const st = roster.getState();
    const ready = prepSeats().length >= 2;
    const go = withKey(button('hr-rl-btn hr-rl-btn--primary hr-rl-go', st.spectating ? t.startWatch : t.startGame, () => start()), 'next');
    if (!ready) go.setAttribute('aria-disabled', 'true');
    const setup = button('hr-rl-btn', t.tableSetup, () => openSheet());
    setup.setAttribute('aria-haspopup', 'dialog');
    const watch = button('hr-rl-btn', t.watchAi, () => roster.setSpectating(!st.spectating));
    watch.setAttribute('aria-pressed', String(!!st.spectating));
    const row = el('div', 'hr-rl-pair');
    row.append(setup, watch);
    actions.classList.add('is-prep');
    actions.replaceChildren(go, row);
  }

  function drawWaitRow(s) {
    // Something to do while an AI decides: heckle it, or call the shot when only watching.
    const cur = seatOf(s, s.current);
    const deciding = cur?.kind === 'bot' && !roundPause && overlay === null;
    if (!deciding) return null;
    if (!watching(s)) {
      const row = el('div', 'hr-rl-chatter');
      const left = s.loaded.live - s.fired.live;
      for (const text of [t.chatDare, left > 0 ? fill(t.chatCount, { n: left }) : null, t.chatHurry].filter(Boolean)) {
        row.append(button('hr-rl-chip', text, () => heckle(text)));
      }
      return row;
    }
    const row = el('div', 'hr-rl-guess');
    row.append(el('span', 'hr-rl-guess__label', t.guessPrompt));
    for (const kind of ['live', 'blank']) {
      const b = button('hr-rl-chip', '', () => { if (!guess) { guess = kind; paint(); } });
      b.append(shellsRow([kind]), ' ', kind === 'live' ? t.liveShell : t.blankShell);
      b.setAttribute('aria-pressed', String(guess === kind));
      if (guess && guess !== kind) b.setAttribute('aria-disabled', 'true');
      row.append(b);
    }
    return row;
  }

  function drawActions(s) {
    actions.classList.remove('is-prep');
    if (s.phase !== 'turn') { actions.replaceChildren(); return; }
    if (unsure) {
      const b = button('hr-rl-btn hr-rl-btn--primary hr-rl-go', t.aiRecheck, recheck);
      if (rechecking) b.setAttribute('aria-disabled', 'true');
      actions.replaceChildren(el('p', 'hr-rl-unsure', t.aiUnsure), b);
      return;
    }
    const wait = drawWaitRow(s);
    if (watching(s)) {
      const rows = [];
      if (wait) rows.push(wait);
      if (roundPause) {
        rows.push(withKey(button('hr-rl-btn hr-rl-btn--primary hr-rl-go', t.continueNextRound, continueRound), 'next'));
      } else {
        const auto = button('hr-rl-btn', autoplay ? t.autoPlayOn : t.autoPlayOff, () => { autoplay = !autoplay; paint(); schedule(); });
        auto.setAttribute('aria-pressed', String(autoplay));
        const next = withKey(button('hr-rl-btn', t.nextStep, () => nextStep()), 'next');
        if (autoplay) next.setAttribute('aria-disabled', 'true');
        const pair = el('div', 'hr-rl-pair');
        pair.append(auto, next);
        rows.push(pair);
      }
      actions.replaceChildren(...rows);
      return;
    }
    const me = human(s);
    const myTurn = s.current === me.id && !busy && !blockedNow();
    if (!target || target === me.id || seatOf(s, target)?.hp <= 0) target = nextAlive(s, me.id);
    const tgt = seatOf(s, target);
    const self = withKey(button('hr-rl-btn self', '', () => { if (myTurn) shoot('self'); }), 'shootSelf');
    self.prepend(el('span', '', t.shootSelf), el('small', '', t.shootSelfHint));
    const other = withKey(button('hr-rl-btn hr-rl-btn--primary', '', () => { if (myTurn && tgt) shoot(tgt.id); }), 'shootTarget');
    other.prepend(el('span', '', fill(t.shootTarget, { target: tgt ? label(tgt) : '' })), el('small', '', t.selectTargetHint));
    if (!myTurn) {
      // While someone else decides, both buttons say who the table is waiting for.
      const waitFor = s.current && s.current !== me.id ? fill(t.waitSeat, { n: SEATS.indexOf(s.current) + 1 }) : '';
      for (const b of [self, other]) {
        b.setAttribute('aria-disabled', 'true');
        if (waitFor) b.querySelector('small').textContent = waitFor;
      }
    }
    const pair = el('div', 'hr-rl-shoot');
    pair.append(self, other);
    actions.replaceChildren(...(wait ? [wait, pair] : [pair]));
  }

  function showLoadCard(s) {
    const card = el('section', 'hr-rl-load');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    const h = el('h2', '', fill(t.loadedLine, { live: s.loaded.live, blank: s.loaded.blank }));
    h.id = 'hr-rl-load-title';
    card.setAttribute('aria-labelledby', h.id);
    card.append(el('div', 'hr-rl-style', fill(t.roundLabel, { round: s.round })), h,
      shellsRow([...Array(s.loaded.live).fill('live'), ...Array(s.loaded.blank).fill('blank')]));
    overlay = 'load';
    shade.replaceChildren(card);
    shade.hidden = false;
    shade.onclick = () => endLoadCard();
    juice('cylinder:spin');
    clearTimeout(loadTimer);
    loadTimer = setTimeout(endLoadCard, reduced() ? 600 : LOAD_MS);
    paint();
  }
  function endLoadCard() {
    if (overlay !== 'load') return;
    clearTimeout(loadTimer);
    overlay = null;
    shade.onclick = null;
    shade.hidden = true;
    shade.replaceChildren();
    paint();
    schedule();
  }

  function showResult(s) {
    hud.hideTip();
    const card = el('section', 'hr-rl-result');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    const body = el('div', 'hr-rl-result__body');
    const win = seatOf(s, s.winner);
    const h = el('h2', '', win ? fill(t.winnerTitle, { name: nameOf(win) }) : t.roundPaused);
    h.id = 'hr-rl-result-title';
    card.setAttribute('aria-labelledby', h.id);
    body.append(el('span', 'hr-rl-champ', t.champion), h);
    const quote = topQuote(s);
    if (quote) {
      const q = el('figure', 'hr-rl-quote');
      const by = seatOf(s, quote.seat);
      q.append(el('figcaption', '', t.topQuoteLabel), el('blockquote', '', quote.text), el('span', 'hr-rl-style', `${label(by)} · ${nameOf(by)}`));
      body.append(q);
    }
    const titles = matchTitles(s);
    const rank = [...s.seats].sort((a, b) => (b.id === s.winner) - (a.id === s.winner) || b.lasted - a.lasted || b.hp - a.hp);
    const cards = el('div', 'hr-rl-cards');
    for (const x of rank) {
      const c = el('div', 'hr-rl-card' + (x.id === s.winner ? ' win' : ''));
      const head = el('div', 'hr-rl-card__head');
      head.append(el('span', 'hr-rl-num', String(SEATS.indexOf(x.id) + 1)), el('span', 'hr-rl-model', nameOf(x)));
      const dl = el('dl');
      const rows = [[t.statSurvived, String(x.id === s.winner ? s.round : x.lasted)],
        [t.statHitRate, `${x.stats.hitsOnOthers}/${x.stats.shotsAtOthers}`], [t.statSelfBlank, String(x.stats.bestSelfStreak)],
        [t.statBestQuip, x.quote || t.noQuip]];
      for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
      c.append(head, el('span', 'hr-rl-title', t[TITLE_KEY[titles[x.id]]]), dl);
      cards.append(c);
    }
    body.append(cards);
    if (guessLog.total) body.append(el('p', 'hr-rl-style', `${t.statGuess} ${guessLog.right}/${guessLog.total}`));
    const again = button('hr-rl-btn hr-rl-btn--primary', t.rematch, () => deal(s.seats.map((x) => (x.kind === 'human'
      ? { id: x.id, kind: 'human' } : { id: x.id, kind: 'bot', model: x.model, persona: x.persona })), s.spectating));
    const back = button('hr-rl-btn', t.backToLobby, () => { game.dispatch('lobby', {}, { source: 'player' }); openSheet(); });
    const acts = el('div', 'hr-rl-result__actions');
    acts.append(again, back);
    card.append(body, acts);
    shade.onclick = null;
    shade.replaceChildren(card);
    shade.hidden = false;
    again.focus({ preventScroll: true });
  }

  // ---- whole-screen paint from state
  let shownPhase = null;
  function paint() {
    const s = game.state;
    loading.hidden = true;
    table.hidden = false;
    const prep = s.phase === 'lobby';
    if (s.phase !== shownPhase) {
      const was = shownPhase;
      shownPhase = s.phase;
      if (prep) {
        shade.hidden = true; shade.replaceChildren(); overlay = null; say = null; mine = null; roundPause = false;
      }
      if (s.phase === 'result') { juice('match:end'); showResult(s); }
      if (s.phase === 'turn' && was === 'result') { shade.hidden = true; shade.replaceChildren(); }
    }
    const hp1 = !prep && s.phase === 'turn' && s.seats.some((x) => x.hp === 1);
    root.classList.toggle('danger', hp1 || (!prep && s.phase === 'turn' && odds(s) >= 60));
    root.classList.toggle('certain', !prep && s.phase === 'turn' && odds(s) === 100);
    drawSeats(s, prep);
    drawMag(s, prep);
    if (prep) drawPrepActions(); else drawActions(s);
    drawBubble(s, prep);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        bubble.scrollTop = bubble.scrollHeight;
        if (centre.scrollHeight > centre.clientHeight) centre.scrollTop = centre.scrollHeight;
      });
    }
  }

  // ---- moves
  function nextAlive(s, from) {
    const i = s.seats.findIndex((x) => x.id === from);
    for (let k = 1; k <= s.seats.length; k++) { const x = s.seats[(i + k) % s.seats.length]; if (x.hp > 0 && x.id !== from) return x.id; }
    return null;
  }
  function shoot(at) {
    const s = game.state;
    const me = human(s);
    if (!me || s.current !== me.id || busy || blockedNow()) return;
    game.dispatch('shoot', { shootTarget: at, quip: '' }, { source: 'player' });
  }
  function heckle(text) {
    mine = text;
    chatter = text.slice(0, CHATTER_MAX);
    juice('chatter:send');
    paint();
  }
  function nextStep() { if (!autoplay && !busy) { stepOnce = true; schedule(0); } }
  function continueRound() {
    if (!roundPause) return;
    roundPause = false;
    showLoadCard(game.state);
  }

  // Bot turn: the seat's own context (its own model) decides, with the latest heckle in its
  // input. The heckle rides on that one call; it never adds a call. Without contexts, or when
  // the answer is missing or invalid, the seat plays the rules' safe move. When the platform
  // cannot tell whether an answer arrived, the table waits for the player to check, since a
  // guess could play the same seat twice.
  const live = () => game.capabilities.contexts && game.capabilities.saves;
  async function botMove(seatId) {
    const s = game.state;
    if (s.phase !== 'turn' || s.current !== seatId) return { ok: false };
    const beforeShots = s.fireCount;
    const beforeMatch = s.match;
    const heard = chatter;
    chatter = '';
    if (live()) {
      const style = STYLE_PLAY[styleId(seatOf(s, seatId).persona)];
      try {
        const r = await game.turn.run([{ step: CONTEXT[seatId], input: { language: lang, heckle: heard, style } }]);
        // The shot has already landed on screen by now; the notice replaces its line.
        const seat = seatOf(game.state, seatId);
        if (r?.rows?.some((row) => row.status === 'fallback') && seat?.hp > 0) {
          say = { who: t.fallbackBadge, text: fill(t.fallbackNotice, { actor: label(seat) }), fallback: true };
          paint();
        }
      } catch (e) {
        console.warn('AI seat turn did not run', e?.message || e);
      }
      if (game.turn.pending()) { unsure = true; paint(); return { ok: false }; }
      if (!booted) return { ok: false };
      if (game.locked) { paint(); return { ok: false }; }
      // A valid blank on yourself keeps s.current === seatId; check fireCount/match so a landed move never triggers a second fallback shot.
      if (game.state.fireCount !== beforeShots || game.state.match !== beforeMatch ||
          game.state.current !== seatId || game.state.phase !== 'turn') {
        return { ok: true };
      }
    }
    const r = game.dispatch('take_turn', safeMove(game.state), { source: 'system' });
    if (live() && r.ok) {
      const seat = seatOf(game.state, seatId);
      if (seat?.hp > 0) {
        say = { who: t.fallbackBadge, text: fill(t.fallbackNotice, { actor: label(seat) }), fallback: true };
        paint();
      }
    }
    return r;
  }
  let unsure = false;
  let rechecking = false;
  async function recheck() {
    if (rechecking) return;
    rechecking = true;
    paint();
    try {
      await game.turn.resume({ manual: true }).catch((e) => console.warn('AI seat check did not finish', e?.message || e));
      unsure = !!game.turn.pending();
    } finally {
      rechecking = false;
      schedule(0);
    }
  }

  // ---- turn scheduling: always derived from state, so a restore mid-turn picks up again
  function blockedNow() { return !booted || !!hud?.drawerOpen || settingsOpen || sheetOpen || barrier.blocked || overlay !== null || roundPause || !!game.locked || unsure; }
  function schedule(delay = THINK_MS) {
    if (busy) {
      const at = Date.now() + delay;
      queuedAt = queuedAt === null ? at : Math.max(queuedAt, at);
      return;
    }
    clearTimeout(timer);
    const my = ++gen;
    thinking = null;
    const s = game.state;
    const cur = s.phase === 'turn' ? seatOf(s, s.current) : null;
    if (!cur || cur.kind !== 'bot' || blockedNow() || (watching(s) && !autoplay && !stepOnce)) { paint(); return; }
    thinking = cur.id;
    paint();
    timer = setTimeout(async () => {
      if (my !== gen) return;
      stepOnce = false;
      busy = true;
      queuedAt = null;
      try { await botMove(cur.id); } catch { /* handled via fallback/paint */ } finally {
        busy = false;
        thinking = null;
      }
      if (!booted) return;
      const nextAt = queuedAt;
      queuedAt = null;
      if (nextAt !== null) {
        schedule(Math.max(0, nextAt - Date.now()));
      } else {
        paint();
      }
    }, delay);
  }

  // ---- effects from events, then schedule the next turn after them
  function onEvents(events = []) {
    const s = game.state;
    let wait = THINK_MS;
    let loaded = null;
    for (const e of events) {
      if (e.type === 'deal') { say = null; mine = null; roundPause = false; target = null; guess = null; }
      if (e.type === 'shot') {
        const by = seatOf(s, e.by), at = seatOf(s, e.at);
        const self = e.by === e.at;
        const text = e.live ? fill(self ? t.shotLiveSelf : t.shotLiveTarget, { actor: label(by), target: label(at) })
          : fill(self ? t.shotBlankSelf : t.shotBlankTarget, { actor: label(by) });
        say = e.quip ? { who: `${label(by)} · ${nameOf(by)}`, text: e.quip } : { who: label(by), text };
        clearTimeout(bubbleTimer);
        if (e.quip) bubbleTimer = setTimeout(() => { if (say?.text === e.quip) { say = { who: label(by), text }; paint(); } }, BUBBLE_MS);
        if (at?.hp <= 0) say = { who: label(by), text: fill(t.shotOut, { target: label(at) }) };
        if (guess) {
          const right = guess === (e.live ? 'live' : 'blank');
          guessLog.total++;
          guessLog.streak = right ? guessLog.streak + 1 : 0;
          if (right) guessLog.right++;
          say = { who: t.guessPrompt, text: right ? fill(t.guessRight, { n: guessLog.streak }) : t.guessWrong };
          guess = null;
        }
        if (by.kind === 'bot') mine = null;
        flash = { [e.at]: e.live ? 'hit' : 'blank' };
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => { flash = {}; paint(); }, reduced() ? 0 : FLASH_MS);
        juice(e.live ? 'trigger:live' : 'trigger:blank');
        wait = BUBBLE_MS + (e.quip ? BUBBLE_MS : 0);
      }
      if (e.type === 'combo') {
        say = { who: label(seatOf(s, e.by)), text: fill(t.comboLine, { actor: label(seatOf(s, e.by)), n: e.streak }) };
        juice('player:combo');
      }
      if (e.type === 'load') loaded = e;
    }
    if (loaded && s.phase === 'turn') {
      if (loaded.round >= 2 && watching(s)) { roundPause = true; paint(); return; }
      clearTimeout(loadTimer);
      overlay = 'load-wait';
      loadTimer = setTimeout(() => { overlay = null; if (game.state.phase === 'turn') showLoadCard(game.state); }, loaded.round === 1 ? 0 : wait);
      paint();
      return;
    }
    paint();
    schedule(wait);
  }

  // ---- lifecycle
  let hud = null, input = null;
  const mount = async () => { booted = true; paint(); schedule(); };
  const barrier = createBarrier({
    sdk, game, root, needs: [], mount,
    unmount: () => { booted = false; clearTimeout(timer); queuedAt = null; gen++; },
    onNewGame: () => { unsure = false; return game.save.startNew(seed()); },
  });
  sdk.on('dispose', () => { booted = false; queuedAt = null; gen++; clearTimeout(timer); clearTimeout(loadTimer); clearTimeout(bubbleTimer); clearTimeout(flashTimer); barrier.dispose(); sound.close(); roster.unmount(); });
  const fine = !!globalThis.matchMedia?.('(pointer: fine)').matches;
  hud = createGameHud({
    container: root, barrier, sdk, locale: lang, field: main, title: t.brand,
    buttons: { settings: fine },
    components: COMPONENTS.map(({ id, key }) => ({ id, name: NAMES[lang][key], role: t.compRole[id] })),
    settingsAction: { onClick: () => input?.openSettings() },
    audio: { muted, onToggle: (on) => { muted = on; try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* private mode */ } } },
  });
  sdk.on('dispose', () => hud.destroy());

  // Keyboard only: the buttons are the touch controls. Keycaps follow the player's bindings.
  const ACTIONS = {
    shootSelf: { type: 'button', label: t.actShootSelf, keys: ['KeyQ'] },
    shootTarget: { type: 'button', label: t.actShootTarget, keys: ['KeyE'] },
    next: { type: 'button', label: t.actNextStep, keys: ['Space'] },
    ...Object.fromEntries(SEATS.map((id, i) => ['seat' + (i + 1), { type: 'button', label: fill(t.actTarget, { n: i + 1 }), keys: ['Digit' + (i + 1)] }])),
  };
  const takeBindings = (b) => {
    if (!b || typeof b !== 'object') return;
    for (const [k, v] of Object.entries(b)) if (Array.isArray(v) && k in ACTIONS) keys[k] = v.find(Boolean) || null;
  };
  for (const [k, v] of Object.entries(ACTIONS)) keys[k] = v.keys[0];
  // Read what virtual-input restores, so keycaps match a rebinding from an earlier visit.
  const storage = {
    get(k) {
      let v = null;
      try { v = localStorage.getItem(k); } catch { /* private mode */ }
      try { takeBindings(JSON.parse(v)?.bindings); } catch { /* nothing stored */ }
      return v;
    },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  input = createVirtualInput({ container: main, storageKey: 'roulette', sdk, storage, showKeyHints: false, actions: ACTIONS });
  sdk.on('dispose', () => input.destroy());
  input.on('bindings:change', (b) => { takeBindings(b); paint(); });
  input.on('settings', (e) => { settingsOpen = !!e.open; schedule(); });
  input.on('action', (e) => {
    if (!e.pressed || hud.drawerOpen || sheetOpen) return;
    const s = game.state;
    if (s.phase === 'lobby') { if (e.action === 'next') start(); return; }
    if (s.phase !== 'turn') return;
    if (e.action === 'next') { if (roundPause) continueRound(); else if (watching(s)) nextStep(); return; }
    if (e.action === 'shootSelf') shoot('self');
    else if (e.action === 'shootTarget') { if (target) shoot(target); }
    else if (e.action.startsWith('seat')) {
      const id = SEATS[Number(e.action.slice(4)) - 1];
      const me = human(s);
      if (me && s.current === me.id && id !== me.id && seatOf(s, id)?.hp > 0) { target = id; paint(); }
    }
  });
  game.on('state:change', (e) => {
    if (e.reason === 'restore') { shownPhase = null; overlay = null; roundPause = false; shade.hidden = true; unsure = !!game.turn.pending(); if (booted) { paint(); schedule(); } return; }
    onEvents(e.events);
    if (e.events?.some((x) => x.type === 'end' || x.type === 'deal' || x.type === 'load')) void game.save.checkpoint().catch(() => {});
  });
  // The components drawer makes the page inert while open; resume the bots when it closes.
  new MutationObserver(() => schedule()).observe(main, { attributes: true, attributeFilter: ['inert'] });

  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (!restored && !barrier.restoreOffered && game.save.startNew(seed()) === false) barrier.offerRestore();
  await game.turn.resume().catch(() => null);
  unsure = !!game.turn.pending();
  await mount();
  barrier.mounted();
}
