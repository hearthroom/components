// Starport Arena: the page around the rules. It samples virtual-input on a fixed 30 Hz
// tick, sends the sampled inputs to the rules as `step` commands, and lets Phaser draw the
// interpolated state. Nothing here talks to a model.
import { TICK_HZ, ARENA, RULES, quantize, starport } from './rules.mjs';
import { starportScene } from './scene.mjs';
import { STARPORT_UI, starportLocale, fill } from './copy.mjs';
import css from './style.mjs';

const TICK_MS = 1000 / TICK_HZ;
const COMPONENTS = [
  { id: 'community/virtual-input', key: 'virtual-input' },
  { id: 'official/engine-phaser', key: 'engine-phaser' },
  { id: 'official/game-core', key: 'game-core' },
  { id: 'community/game-hud-kit', key: 'game-hud-kit' },
  { id: 'community/game-barrier', key: 'game-barrier' },
];
const NAMES = {
  'zh-Hant': { 'virtual-input': '虛擬輸入', 'engine-phaser': 'Phaser 2D 引擎', 'game-core': '遊戲核心', 'game-hud-kit': '遊戲頂欄工具組', 'game-barrier': '遊戲防護層' },
  'zh-Hans': { 'virtual-input': '虚拟输入', 'engine-phaser': 'Phaser 2D 引擎', 'game-core': '游戏核心', 'game-hud-kit': '游戏顶栏工具组', 'game-barrier': '游戏防护层' },
  en: { 'virtual-input': 'Virtual input', 'engine-phaser': 'Phaser 2D engine', 'game-core': 'Game core', 'game-hud-kit': 'Game HUD kit', 'game-barrier': 'Game barrier' },
  ja: { 'virtual-input': 'バーチャル入力', 'engine-phaser': 'Phaser 2D エンジン', 'game-core': 'ゲームコア', 'game-hud-kit': 'ゲーム HUD キット', 'game-barrier': 'ゲームバリア' },
  ko: { 'virtual-input': '가상 입력', 'engine-phaser': 'Phaser 2D 엔진', 'game-core': '게임 코어', 'game-hud-kit': '게임 HUD 키트', 'game-barrier': '게임 배리어' },
};
const MUTE_KEY = 'starport:muted';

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

/** Tiny synthesized blips, so the card needs no audio files. */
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
  return {
    play(type) {
      if (type === 'core') tone(880, 120);
      else if (type === 'pulse') { tone(660, 90); setTimeout(() => tone(1320, 160), 70); }
      else if (type === 'bump') tone(140, 180, 'square', 0.04);
      else if (type === 'dash') tone(420, 90, 'triangle', 0.04);
      else if (type === 'end') tone(520, 300, 'triangle');
    },
    close() { try { ctx?.close(); } catch { /* already closed */ } },
  };
}

export async function play(sdk, manifest) {
  const lang = starportLocale(sdk.user?.get?.()?.locale);
  const t = STARPORT_UI[lang];
  sdk.stage.open('full');

  const root = el('div', 'hr-card-starport');
  root.lang = lang;
  const stage = el('div', 'hr-card-stage');
  const playArea = el('div', 'hr-card-play');
  const host = el('div', 'hr-card-host');
  const loading = el('div', 'hr-card-loading', '…');
  const readout = el('div', 'hr-card-readout');
  readout.setAttribute('aria-hidden', 'true');
  const time = el('span', 'hr-card-readout__time');
  const score = el('span', 'hr-card-readout__score');
  const combo = el('span', 'hr-card-readout__combo');
  readout.append(time, score, combo);
  const replayBar = el('div', 'hr-card-replay');
  replayBar.hidden = true;
  replayBar.setAttribute('role', 'status');
  const shade = el('div', 'hr-card-shade');
  shade.hidden = true;
  playArea.append(host, loading, readout);
  stage.append(playArea, replayBar, shade);
  root.append(el('style', '', css), stage);
  sdk.stage.el().replaceChildren(root);

  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }, { createVirtualInput }, { createGameHud }] = await Promise.all(['core', 'barrier', 'virtual-input', 'game-hud-kit'].map(load));
  const seed = () => 'starport:' + Date.now();
  const game = core.createGame(starport, sdk, { assetManifest: manifest, seed: seed() });

  // ---- view model the scene reads every frame
  let prev = null, acc = 0, paused = false, replay = null, heading = 0, lastScheme = null;
  const sound = blips();
  let muted = (() => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } })();
  const modeOf = () => (root.closest('[data-theme]')?.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  let mode = modeOf();
  const tokens = () => {
    const cs = getComputedStyle(root);
    return { accent: cs.getPropertyValue('--chat-accent').trim(), danger: cs.getPropertyValue('--chat-danger').trim() };
  };
  let colors = tokens();
  sdk.on?.('theme:change', () => { mode = modeOf(); colors = tokens(); });

  let input = null;
  const model = {
    get heading() { return heading; },
    set heading(v) { heading = v; },
    view() {
      return { state: game.state, prev, alpha: Math.min(1, acc / TICK_MS), replay, mode, ...colors };
    },
    tick(delta) {
      if (replay) { replay.upTo = Math.min(replay.points.length - 1, replay.upTo + (delta / 1000) * replay.speed); if (replay.upTo >= replay.points.length - 1) endReplay(); return; }
      const s = game.state;
      if (paused || hud.drawerOpen || s.phase === 'result' || !input || barrier.blocked) { acc = 0; return; }
      acc += Math.min(delta, 250);
      const n = Math.min(RULES.maxStepTicks, Math.floor(acc / TICK_MS));
      if (!n) return;
      acc -= n * TICK_MS;
      const move = input.axis('move');
      const sample = quantize(move, input.pressed('dash'));
      if (sample[0] || sample[1] || sample[2]) hud.playerActed();
      prev = { ship: { ...s.ship } };
      game.dispatch('step', { inputs: Array.from({ length: n }, () => sample) }, { source: 'player' });
      paint();
    },
    sound(type) { if (!muted) sound.play(type); },
  };

  // ---- DOM readouts and result
  let shownPhase = null;
  function paint() {
    const s = game.state;
    time.textContent = fill(t.timeUnit, { s: (s.left / TICK_HZ).toFixed(1) });
    score.textContent = fill(t.score, { n: s.score });
    const mult = 1 + Math.min(4, Math.floor(s.combo / 2));
    combo.hidden = mult < 2;
    combo.textContent = fill(t.combo, { n: mult });
    readout.classList.toggle('paused', paused);
    if (s.phase !== shownPhase) {
      shownPhase = s.phase;
      if (s.phase === 'result') showResult();
      else { shade.hidden = true; shade.replaceChildren(); }
      if (s.phase === 'ready') showTip();
    }
  }
  function showTip() {
    const touch = (input?.scheme ?? 'kbm') === 'touch';
    hud.showTip(touch ? t.tipTouch : t.tipKbm, { autoHideMs: 0 });
  }
  function schemeLabel(list) {
    if (list.includes('touch') && list.includes('kbm')) return t.schemeBoth;
    return list.includes('touch') ? t.schemeTouch : t.schemeKbm;
  }
  function showResult() {
    hud.hideTip();
    const s = game.state;
    const card = el('section', 'hr-card-result');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    const h = el('h2', '', t.resultTitle);
    h.id = 'hr-card-result-title';
    card.setAttribute('aria-labelledby', h.id);
    const dl = el('dl');
    for (const [k, v] of [[t.statCores, s.eaten], [t.statMaxCombo, '×' + (1 + Math.min(4, Math.floor(s.maxCombo / 2)))], [t.statScheme, schemeLabel(s.schemes)]]) dl.append(el('dt', '', k), el('dd', '', String(v)));
    const again = button('hr-card-btn hr-card-btn--primary', t.playAgain, () => {
      game.dispatch('again', {}, { source: 'player' });
      lastScheme = null; // a new run records its own control schemes
      noteScheme(input?.scheme);
      fitArena();
      prev = null;
      paint();
    });
    const watch = button('hr-card-btn', t.watchReplay, startReplay);
    watch.disabled = s.trail.length < 2;
    const parts = button('hr-card-btn hr-card-btn--link', t.viewComponents + ' ↗', () => hud.openComponentsDrawer());
    card.append(h, el('p', 'hr-card-result__score', String(s.score)), el('p', 'hr-card-result__label', t.statScore), dl, again, watch, parts);
    shade.replaceChildren(card);
    shade.hidden = false;
    again.focus({ preventScroll: true });
  }

  // ---- replay: the rules record the ship's path every 0.2 s; the card plays it back
  function startReplay() {
    const trail = game.state.trail;
    if (trail.length < 2) return;
    const seconds = Math.min(8, Math.max(3, trail.length / 30));
    replay = { points: trail, upTo: 0, speed: (trail.length - 1) / seconds };
    shade.hidden = true;
    root.classList.add('replaying');
    replayBar.replaceChildren(el('span', '', t.replaying), button('', t.stopReplay, endReplay));
    replayBar.hidden = false;
    replayBar.querySelector('button').focus({ preventScroll: true });
  }
  function endReplay() {
    if (!replay) return;
    replay = null;
    root.classList.remove('replaying');
    replayBar.hidden = true;
    shownPhase = null;
    paint();
  }

  // ---- arena size follows the screen for each new run
  function fitArena() {
    const s = game.state;
    if (s.phase !== 'ready' || s.tick !== 0) return;
    const w = Math.round(Math.min(ARENA.maxW, Math.max(ARENA.minW, host.clientWidth || ARENA.w)));
    const h = Math.round(Math.min(ARENA.maxH, Math.max(ARENA.minH, host.clientHeight || ARENA.h)));
    if (s.arena.w !== w || s.arena.h !== h) game.dispatch('arena', { w, h }, { source: 'player' });
  }

  // ---- lifecycle
  let adapter = null, hud = null;
  const mount = async () => {
    loading.hidden = false;
    await adapter.mount(host, game);
    loading.hidden = true;
    adapter.setMuted(muted);
    adapter.resize();
    fitArena();
    paint();
  };
  const barrier = createBarrier({
    sdk, game, root, needs: [], mount,
    unmount: () => adapter?.unmount(),
    onNewGame: () => game.save.startNew(seed()),
    onStripChange: () => adapter?.resize(),
  });
  hud = createGameHud({
    container: root, barrier, sdk, locale: lang, field: playArea, title: t.brand,
    components: COMPONENTS.map(({ id, key }) => ({ id, name: NAMES[lang][key], role: t.compRole[id] })),
    settingsAction: { onClick: () => input?.openSettings(), label: t.pause },
    audio: { muted, onToggle: (on) => { muted = on; adapter?.setMuted(on); try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch { /* private mode */ } } },
    drawerToggle: { label: t.debugToggle, checked: false, onChange: (on) => { input?.showMonitor(on); root.classList.toggle('monitor', on); adapter?.resize(); } },
  });
  sdk.on('dispose', () => { barrier.dispose(); hud.destroy(); sound.close(); });
  await barrier.whenPlayable();

  const [{ default: Phaser }, { createPhaserAdapter }] = await Promise.all(['engine/phaser', 'engine/adapter'].map(load));
  adapter = createPhaserAdapter({ Phaser, sdk, scene: starportScene(model), config: { audio: { noAudio: true }, backgroundColor: '#0d1b2e' } });

  input = createVirtualInput({
    container: stage, storageKey: 'starport', sdk, showKeyHints: true,
    actions: {
      move: { type: 'axis2d', label: t.move, touch: 'joystick', keys: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' }, altKeys: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' } },
      dash: { type: 'button', label: t.dash, touch: { kind: 'button', slot: 'primary' }, keys: ['Space', 'ShiftLeft'], mouse: 'left' },
      pause: { type: 'button', label: t.pause, keys: ['Escape'], hint: { hidden: true } },
    },
  });
  sdk.on('dispose', () => input.destroy());
  const noteScheme = (scheme) => {
    if (!scheme || scheme === lastScheme) return;
    lastScheme = scheme;
    if (game.state.phase !== 'result') game.dispatch('scheme', { scheme }, { source: 'player' });
    if (game.state.phase === 'ready' && !hud.drawerOpen) showTip();
  };
  input.on('scheme:change', (e) => noteScheme(e.scheme));
  input.on('action', (e) => { if (e.action === 'pause' && e.pressed && !hud.drawerOpen && !replay) input.openSettings(); });
  input.on('settings', (e) => {
    paused = e.open;
    if (e.open && game.state.phase === 'playing') hud.showBanner(t.pausedBanner);
    paint();
  });
  game.on('state:change', (e) => {
    if (e.reason === 'restore') { prev = null; shownPhase = null; paint(); return; }
    if (e.events?.some((x) => x.type === 'end')) void game.save.checkpoint().catch(() => {});
  });

  const restored = await game.save.restore();
  await barrier.whenPlayable();
  // The core refuses a fresh start while it cannot tell this chat's saves apart; the
  // barrier then lets the player choose instead of leaving a game that ignores input.
  if (!restored && !barrier.restoreOffered && game.save.startNew(seed()) === false) barrier.offerRestore();
  await mount();
  noteScheme(input.scheme);
  paint();
  barrier.mounted();
}
