// Launch rule for the harbor demo card. scripts/build-demo-card.mjs inlines this file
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
    quote: (n, max) => `港務長會決定下一段的天氣。預估 ${n} 點，最多 ${max} 點。`,
    confirm: '確定', cancel: '取消', asking: '港務長正在看天色…',
    applied: (c) => `港務長的預報已生效${c == null ? '' : `，扣了 ${c} 點`}。`,
    fallback: (c) => `港務長沒給出有效的預報，改照航海規則換天氣${c == null ? '' : `，扣了 ${c} 點`}。`,
    failed: '這一步沒有完成，沒有扣點。', stopped: '已停止。',
    failedCharged: (c) => `這一步沒有完成，已用掉的部分扣了 ${c} 點。`,
    unknown: '這一步沒有完成，是否扣點以港務長分頁的紀錄為準。',
    noContexts: '這個站台目前不能請港務長預報，開船與賣貨照常可玩。',
    missing: '找不到這段對話的存檔。要開新的一局嗎？',
    loadFailed: '遊戲沒有載入成功，重新整理頁面再試一次。',
    resume: '回到遊戲', resumeFailed: '沒能回到遊戲，請再試一次。',
  },
  en: {
    weather: { calm: 'calm', fog: 'fog', storm: 'storm' },
    status: (s) => `Coins ${s.coins}/10 · Cargo ${s.cargo} · Fuel ${s.fuel} · ${TEXT.en.weather[s.weather]}`,
    won: 'Full hold, you won this round.', lost: 'Out of fuel, you lost this round.',
    ask: 'Ask the harbormaster', newGame: 'New game', mute: 'Mute', unmute: 'Unmute',
    quote: (n, max) => `The harbormaster sets the next leg's weather. About ${n} credits, at most ${max}.`,
    confirm: 'OK', cancel: 'Cancel', asking: 'The harbormaster is reading the sky…',
    applied: (c) => `The forecast is in${c == null ? '' : `, ${c} credits charged`}.`,
    fallback: (c) => `No valid forecast came back, so the sailing rules set the weather${c == null ? '' : `; ${c} credits charged`}.`,
    failed: 'This step did not finish. No credits were charged.', stopped: 'Stopped.',
    failedCharged: (c) => `This step did not finish. ${c} credits were charged for what it used.`,
    unknown: 'This step did not finish. Check the harbormaster tab for whether credits were charged.',
    noContexts: 'This site cannot ask the harbormaster yet. Sailing and selling still work.',
    missing: 'No save was found for this chat. Start a new game?',
    loadFailed: 'The game did not load. Reload the page and try again.',
    resume: 'Back to game', resumeFailed: "Couldn't get back to the game. Try again.",
  },
};

const sdk = window.sdk;
const lang = /^zh/i.test(navigator.language || '') ? 'zh-Hant' : 'en';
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

// The resume entry lives in the chat page, right above the composer, so it is drawn
// with the shell's --chat-* colours rather than the stage's own palette.
const RESUME_CSS = `
.hr-game-resume{flex:none;padding:8px 12px;border-top:1px solid var(--chat-border);background:var(--chat-bg);color:var(--chat-text)}
.hr-game-resume__fail{display:flex;align-items:center;gap:6px;margin:0 0 6px;font-size:13px;color:var(--chat-text)}
.hr-game-resume__fail::before{content:'';flex:none;width:8px;height:8px;border-radius:50%;background:#e5484d}
.hr-game-resume__btn{display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;width:100%;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid color-mix(in srgb,var(--chat-accent) 55%,transparent);background:color-mix(in srgb,var(--chat-accent) 14%,var(--chat-bg));color:var(--chat-text);font:inherit;cursor:pointer}
.hr-game-resume__btn:disabled{cursor:default}
.hr-game-resume__btn:focus-visible{outline:2px solid var(--chat-accent);outline-offset:2px}
.hr-game-resume__btn svg{flex:none;width:20px;height:20px}
.hr-game-resume__btn[aria-busy="true"] svg{animation:hr-game-resume-spin .9s linear infinite}
@media (min-width:700px){.hr-game-resume__btn{width:auto}}
@media (prefers-reduced-motion:reduce){.hr-game-resume__btn[aria-busy="true"] svg{animation:none}}
@keyframes hr-game-resume-spin{to{transform:rotate(360deg)}}`;
const PAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 8h10a4 4 0 0 1 4 4.5l-.6 3.2a2.4 2.4 0 0 1-4.2 1.1L14.6 15H9.4l-1.6 1.8a2.4 2.4 0 0 1-4.2-1.1L3 12.5A4 4 0 0 1 7 8z"/><path d="M8 10.5v3M6.5 12h3"/><path d="M15.5 11.5h.01M17.5 13h.01"/></svg>';
const SPIN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>';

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
  let game; let adapter; let harborScene;
  try {
    const core = await import(url('core'));
    const template = await import(url('template'));
    harborScene = template.harborScene;
    game = core.createGame(template.harbor, sdk, { assetManifest: MANIFEST });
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
    ask.disabled = busy || !!s.over || !s.started || !game.capabilities.contexts;
  };

  let busy = false;
  let muted = false;
  const ask = el('button', BUTTON, t.ask);
  const fresh = el('button', BUTTON, t.newGame);
  const mute = el('button', BUTTON, t.mute);
  for (const b of [ask, fresh, mute]) { b.type = 'button'; actions.append(b); }

  // Saves are rate limited, so checkpoint at natural break points only.
  let saving = null;
  const checkpoint = () => { saving = saving || game.save.checkpoint().catch(() => null).finally(() => { saving = null; }); };

  game.on('state:change', (e) => {
    draw();
    if (e && e.reason === 'command' && (e.events || []).some((x) => x.type === 'cargo:sold' || x.type === 'harbor:over')) checkpoint();
  });
  // The model's line is untrusted text: it is only ever set through textContent.
  let line = '';
  game.on('weather:changed', (e) => { line = typeof e.line === 'string' ? e.line : ''; });
  game.on('capability:missing', (e) => { if (e.capability === 'contexts') say(t.noContexts); draw(); });
  game.on('turn:needs-attention', () => say(t.unknown));
  // A new chat has no save yet, so only ask after the player moved to another chat
  // or rewound; the first restore on page load just keeps the fresh game.
  let booting = true;
  game.on('save:missing', () => { if (!booting) say(t.missing, [[t.newGame, () => { game.save.startNew(); say(''); }]]); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) checkpoint(); });

  function report(result) {
    const row = result && result.rows && result.rows[0];
    if (!row) return;
    // Only a settled zero charge may be described as free; settled is true or null.
    const unfinished = row.charged === 0 && row.settled === true ? t.failed
      : Number.isFinite(row.charged) && row.settled === true ? t.failedCharged(row.charged) : t.unknown;
    const text = { applied: t.applied(row.charged), fallback: t.fallback(row.charged), failed: unfinished, stopped: row.status === 'stopped' && row.charged === 0 ? t.stopped : unfinished, unknown: t.unknown }[row.status];
    if (text) say(row.status === 'applied' && line ? line + '\n' + text : text);
    line = '';
  }

  ask.addEventListener('click', async () => {
    if (busy) return;
    busy = true; draw();
    // Planning never spends. Once run starts, an error says nothing about the charge,
    // so the player is sent to the context record instead of being told it was free.
    let running = false;
    try {
      const quote = await game.turn.plan([{ step: 'forecast' }]);
      if (!quote.steps.every((s) => s.ok)) { say(t.noContexts); return; }
      const proceed = await new Promise((resolve) => say(t.quote(quote.expectedCharge ?? quote.maxCharge, quote.maxCharge), [[t.cancel, () => resolve(false)], [t.confirm, () => resolve(true)]]));
      if (!proceed) { say(''); return; }
      say(t.asking);
      running = true;
      report(await game.turn.run(quote, { maxCharge: quote.maxCharge }));
    } catch (error) {
      console.warn('[harbor] turn', error);
      say(running ? t.unknown : t.failed);
    } finally {
      busy = false; draw();
    }
  });
  fresh.addEventListener('click', () => {
    if (busy) return;
    game.save.startNew();
    game.dispatch('start', {}, { source: 'system' });
    say('');
  });
  mute.addEventListener('click', () => {
    muted = !muted;
    adapter.setMuted(muted);
    mute.textContent = muted ? t.unmute : t.mute;
  });

  // Back with the stage open, or a chat switch, closes the stage and the adapter
  // unmounts. The game itself stays, so a bar above the composer brings it back.
  // Back can land at any await below, so every mount checks the stage is still open.
  let resume = null;
  let ready = false;
  function hideResume() { if (resume) { resume.remove(); resume = null; } }
  function showResume(failed) {
    if (!document.getElementById('hr-game-resume-css')) {
      const css = document.createElement('style');
      css.id = 'hr-game-resume-css';
      css.textContent = RESUME_CSS;
      document.head.append(css);
    }
    hideResume();
    resume = document.createElement('div');
    resume.className = 'hr-game-resume';
    if (failed) {
      const fail = el('p', '', t.resumeFailed);
      fail.className = 'hr-game-resume__fail';
      fail.setAttribute('role', 'alert');
      resume.append(fail);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hr-game-resume__btn';
    button.innerHTML = PAD_ICON;
    button.append(t.resume);
    button.addEventListener('click', reopen);
    resume.append(button);
    const composer = document.querySelector('[data-chat="composer"]');
    if (composer && composer.parentNode) composer.before(resume);
    else (document.querySelector('[data-chat="root"]') || document.body).append(resume);
    button.focus({ preventScroll: true });
  }
  async function reopen() {
    const button = resume && resume.querySelector('button');
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.firstElementChild.outerHTML = SPIN_ICON;
    try {
      sdk.stage.open('full');
      const box = sdk.stage.el();
      if (!box) throw new Error('stage unavailable');
      if (root.parentNode !== box) { box.textContent = ''; box.append(root); }
      await adapter.mount(host, game);
      if (!sdk.stage.visible()) { adapter.unmount(); showResume(false); return; }
    } catch (error) {
      console.warn('[harbor] resume failed', error);
      try { adapter.unmount(); } catch (e) { /* nothing mounted */ }
      sdk.stage.close();
      showResume(true);
      return;
    }
    hideResume();
    draw();
    root.focus({ preventScroll: true });
  }
  sdk.on('stage:close', () => { if (ready) showResume(false); });

  await game.save.restore().catch(() => false);
  booting = false;
  draw();
  try {
    await adapter.mount(host, game);
  } catch (error) {
    console.warn('[harbor] mount failed', error);
    say(t.loadFailed);
    return;
  }
  ready = true;
  if (!sdk.stage.visible()) { adapter.unmount(); showResume(false); }
  report(await game.turn.resume().catch(() => null));
  draw();
}

start();
