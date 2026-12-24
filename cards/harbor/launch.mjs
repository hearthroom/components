// Launch rule for the harbor game template card. scripts/build-demo-card.mjs inlines this file
// into rules.json as one <script type="module">, replacing the two markers below with
// the card's asset manifest and engine. Every URL comes from the manifest: library
// hosting carries absolute URLs, GitHub hosting carries /gh/ paths that resolve
// against this sandbox's own origin, so the same file works on every site domain.
const MANIFEST = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const ENGINE = /*hr:engine*/'phaser'/*/hr:engine*/;

// Placeholder copy until the copy role sets the final wording in five languages.
const TEXT = {
  'zh-Hant': {
    weather: { calm: '晴', fog: '霧', storm: '暴風' },
    status: (s) => `金幣 ${s.coins}/10 · 貨 ${s.cargo} · 油 ${s.fuel} · ${TEXT['zh-Hant'].weather[s.weather]}`,
    won: '滿載而歸，這一局贏了。', lost: '油用完了，這一局輸了。',
    ask: '問港務長', newGame: '新的一局', mute: '靜音', unmute: '取消靜音',
    asking: '港務長正在看天色…',
    applied: '港務長的預報已生效。',
    fallback: '港務長沒給出有效的預報，改照航海規則換天氣。',
    failed: '這一步沒有完成，沒有扣點。', stopped: '已停止。',
    failedCharged: '這一步沒有完成，請到港務長分頁的紀錄查看。',
    insufficient: '積分不足，這一步沒有開始。',
    modelUnsupported: '這一步需要支援工具的模型，請更換模型後再試。',
    unknown: '這一步沒有完成，是否扣點以港務長分頁的紀錄為準。',
    loadFailed: '遊戲沒有載入成功，重新整理頁面再試一次。',
    newer: '已有較新的遊戲進度，請重新整理網頁，或離開後再進入這張卡片。',
    unverified: '暫時無法確認遊戲進度，請重新整理網頁，或離開後再進入這張卡片。',
  },
  en: {
    weather: { calm: 'calm', fog: 'fog', storm: 'storm' },
    status: (s) => `Coins ${s.coins}/10 · Cargo ${s.cargo} · Fuel ${s.fuel} · ${TEXT.en.weather[s.weather]}`,
    won: 'Full hold, you won this round.', lost: 'Out of fuel, you lost this round.',
    ask: 'Ask the harbormaster', newGame: 'New game', mute: 'Mute', unmute: 'Unmute',
    asking: 'The harbormaster is reading the sky…',
    applied: 'The forecast is in.',
    fallback: 'No valid forecast came back, so the sailing rules set the weather.',
    failed: 'This step did not finish. No credits were charged.', stopped: 'Stopped.',
    failedCharged: 'This step did not finish. Check the harbormaster tab for the record.',
    insufficient: 'Not enough credits, so this step did not start.',
    modelUnsupported: 'This step requires a model with tool support. Switch models and try again.',
    unknown: 'This step did not finish. Check the harbormaster tab for whether credits were charged.',
    loadFailed: 'The game did not load. Reload the page and try again.',
    newer: "There's newer game progress. Reload the page, or leave and reopen this card.",
    unverified: "Can't confirm the game progress right now. Reload the page, or leave and reopen this card.",
  },
};

const sdk = window.sdk;
const lang = /^zh/i.test((sdk && sdk.user && sdk.user.get().locale) || '') ? 'zh-Hant' : 'en';
const t = TEXT[lang];

function url(key) {
  const found = MANIFEST.assets[key];
  if (!found || !found.url) throw new Error('missing asset ' + key);
  return found.url.startsWith('/gh/') ? new URL(found.url, location.origin).href : found.url;
}

function el(tag, style, text) {
  const node = document.createElement(tag);
  if (style) node.style.cssText = style;
  if (text != null) node.textContent = text;
  return node;
}

const BUTTON = 'font:inherit;min-height:44px;padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(10,24,40,.72);color:#fff;cursor:pointer';

async function start() {
  if (!sdk || !sdk.stage) return;
  sdk.stage.open('full');
  const stage = sdk.stage.el();
  stage.textContent = '';
  const root = el('div', 'position:relative;width:100%;height:100%;overflow:hidden;background:#16263d;color:#fff;font:14px/1.4 system-ui,sans-serif;outline:none');
  root.tabIndex = -1;
  const host = el('div', 'position:absolute;inset:0');
  const bar = el('div', 'position:absolute;left:8px;right:8px;top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;pointer-events:none');
  const status = el('div', 'flex:1 1 auto;min-width:0;padding:6px 10px;border-radius:8px;background:rgba(10,24,40,.72)');
  const actions = el('div', 'display:flex;gap:6px;pointer-events:auto');
  const note = el('div', 'position:absolute;left:8px;right:8px;bottom:8px;padding:8px 10px;border-radius:8px;background:rgba(10,24,40,.85);white-space:pre-line;display:none');
  bar.append(status, actions);
  root.append(host, bar, note);
  stage.append(root);

  function say(text, buttons = []) {
    note.textContent = '';
    if (!text) { note.style.display = 'none'; return; }
    note.append(el('div', '', text));
    if (buttons.length) {
      const row = el('div', 'display:flex;gap:6px;margin-top:6px;justify-content:flex-end');
      for (const [label, run] of buttons) {
        const b = el('button', BUTTON, label);
        b.type = 'button';
        b.addEventListener('click', run);
        row.append(b);
      }
      note.append(row);
    }
    note.style.display = 'block';
  }

  // The HUD wraps to two rows on a phone; the board is laid out below its real height.
  const hudInsets = () => ({ top: bar.offsetTop + bar.offsetHeight + 8, bottom: 8 });
  let game; let adapter; let harborScene; let barrier;
  try {
    const core = await import(url('core'));
    const template = await import(url('template'));
    const { createBarrier } = await import(url('barrier'));
    harborScene = template.harborScene;
    game = core.createGame(template.harbor, sdk, { assetManifest: MANIFEST });
    // The harbor is played through the harbormaster, so a site without contexts shows
    // the "can't play here" panel instead of a game that cannot finish. Back with the
    // stage open, or a chat switch, closes the stage; the barrier's return entry
    // above the composer mounts the engine again into the same root.
    // After a rewind, fork or chat switch with no save, the barrier offers to restore from
    // the chat history or start a new game (a new chat's first load just starts fresh).
    barrier = createBarrier({ sdk, game, root, mount: () => adapter.mount(host, game), unmount: () => adapter.unmount(), onNewGame: () => startFresh() });
    // The full stage covers the platform's back button: this one leads back to the chat.
    const back = barrier.closeButton();
    back.style.cssText = 'flex:none;width:44px;height:44px;pointer-events:auto;border:1px solid rgba(255,255,255,.35);border-radius:8px;background:rgba(10,24,40,.72);color:#fff';
    bar.prepend(back);
    await barrier.whenPlayable();
    if (ENGINE === 'three') {
      const { THREE, createThreeAdapter } = await import(url('engine/three'));
      adapter = createThreeAdapter({ THREE, sdk, scene: harborScene({ waterKey: 'water', crateKey: 'crate', sfxKey: 'sfx-pick', insets: hudInsets }) });
    } else {
      const Phaser = (await import(url('engine/phaser'))).default;
      const { createPhaserAdapter } = await import(url('engine/adapter'));
      adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate', sfxKey: 'sfx-pick', labels: () => '', insets: hudInsets }) });
    }
  } catch (error) {
    say(t.loadFailed);
    console.warn('[harbor] load failed', error);
    return;
  }

  const draw = () => {
    const s = game.state;
    status.textContent = t.status(s) + (s.over === 'won' ? ' · ' + t.won : s.over === 'lost' ? ' · ' + t.lost : '');
    // game.locked: another page went further and this one stays stopped until a fresh
    // page; a new game here would overwrite that progress.
    const stale = !!game.locked;
    ask.disabled = stale || busy || !!s.over || !s.started || !game.capabilities.contexts;
    // While a chat is being read, what is on the screen is not the game a new one would replace.
    fresh.disabled = stale || reading;
  };

  let busy = false;
  let muted = false;
  // From the moment a chat is turned to (or read again) until its save is there, or surely is not.
  // A read that failed (unread) is asked again by the core or the barrier, so it is not over yet.
  let reading = false;
  let readDone = [];
  const readEnds = () => { reading = false; for (const go of readDone.splice(0)) go(); draw(); };
  game.on('route:invalidate', ({ reason }) => { if (reason === 'navigation' || reason === 'restore') { reading = true; draw(); } });
  game.on('save:missing', ({ unread }) => { if (!unread) readEnds(); });
  const ask = el('button', BUTTON, t.ask);
  const fresh = el('button', BUTTON, t.newGame);
  const mute = el('button', BUTTON, t.mute);
  for (const b of [ask, fresh, mute]) { b.type = 'button'; actions.append(b); }

  // Saves are rate limited, so checkpoint at natural break points only.
  let saving = null;
  const checkpoint = () => { saving = saving || game.save.checkpoint().catch(() => null).finally(() => { saving = null; }); };

  game.on('state:change', (e) => {
    if (e && e.reason === 'restore') readEnds(); else draw();
    if (e && e.reason === 'command' && (e.events || []).some((x) => x.type === 'cargo:sold' || x.type === 'harbor:over')) checkpoint();
  });
  // Either progress lock needs a fresh page; the card shows text only, no button.
  const LOCKS = { newer_progress: 'newer', progress_unverified: 'unverified' };
  // The model's line is untrusted text: it is only ever set through textContent.
  let line = '';
  game.on('weather:changed', (e) => { line = typeof e.line === 'string' ? e.line : ''; });
  game.on('capability:missing', () => draw());
  // Main-chat steps are the barrier's; the harbor only has the context step.
  game.on('turn:needs-attention', (e) => {
    if (LOCKS[e.error]) { readEnds(); say(t[LOCKS[e.error]]); return; }
    if (e.channel !== 'main') say(t.unknown);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) checkpoint(); });

  function report(result) {
    const row = result && result.rows && result.rows[0];
    if (!row) return;
    const locked = result.rows.find((r) => LOCKS[r.error]);
    if (locked) { say(t[LOCKS[locked.error]]); line = ''; return; }
    // Only a settled zero charge may be described as free; settled is true or null.
    const unfinished = row.error === 'INSUFFICIENT' && row.charged === 0 && row.settled === true ? t.insufficient
      : row.error === 'MODEL_UNSUPPORTED' ? t.modelUnsupported
      : row.charged === 0 && row.settled === true ? t.failed
      : Number.isFinite(row.charged) && row.settled === true ? t.failedCharged : t.unknown;
    const text = {
      applied: t.applied,
      fallback: t.fallback,
      failed: unfinished,
      stopped: row.error === 'INSUFFICIENT' || row.error === 'MODEL_UNSUPPORTED' ? unfinished : (row.charged === 0 ? t.stopped : unfinished),
      unknown: t.unknown,
    }[row.status];
    if (text) say(row.status === 'applied' && line ? line + '\n' + text : text);
    line = '';
  }

  ask.addEventListener('click', async () => {
    if (busy) return;
    busy = true; draw();
    let running = false;
    try {
      if (!game.capabilities.contexts) {
        say(t.failed);
        return;
      }
      say(t.asking);
      running = true;
      report(await game.turn.run([{ step: 'forecast' }]));
    } catch (error) {
      console.warn('[harbor] turn', error);
      if (error?.code === 'INSUFFICIENT') say(t.insufficient);
      else if (error?.code === 'MODEL_UNSUPPORTED') say(t.modelUnsupported);
      else say(running ? t.unknown : t.failed);
    } finally {
      busy = false; draw();
    }
  });
  // false: the core refused the start to keep older progress; the barrier shows R.
  function startFresh() {
    if (game.save.startNew() === false) return false;
    game.dispatch('start', {}, { source: 'system' });
    say('');
    return true;
  }
  fresh.addEventListener('click', () => {
    if (busy || game.locked) return;
    if (!startFresh()) barrier?.offerRestore();
  });
  mute.addEventListener('click', () => {
    muted = !muted;
    adapter.setMuted(muted);
    mute.textContent = muted ? t.unmute : t.mute;
  });

  await game.save.restore().catch(() => false);
  // Holds until the barrier knows whether this chat's history has earlier progress. The player may
  // have turned to another chat meanwhile: then that one is waited for, not what restore() answered.
  await barrier.whenPlayable();
  while (reading && !game.locked) {
    await new Promise((resolve) => { readDone.push(resolve); });
    await barrier.whenPlayable();
  }
  // The first load starts its own game (the barrier only offers restore entries); not
  // while R is up, and a refused start asks for R.
  if (!barrier.restoreOffered && !game.state.started && !startFresh()) barrier.offerRestore();
  draw();
  try {
    await adapter.mount(host, game);
  } catch (error) {
    console.warn('[harbor] mount failed', error);
    say(t.loadFailed);
    return;
  }
  barrier.mounted();
  report(await game.turn.resume().catch(() => null));
  draw();
}

start();
