// official/game-barrier: the two player barriers and the "back to game" entry that
// every game card shows the same way.
//   A  - the site cannot run this card (a required capability is missing): a full
//        stage panel with no buttons; the host's back button is the way out.
//   B1 - a main-chat step was refused and confirmed unsent: a dialog with "try again"
//        (the card re-quotes and confirms the cost itself) and "back to game".
//   B2 - a main-chat step whose outcome cannot be confirmed: same dialog, no retry,
//        and it never says nothing was charged.
// Context steps never raise a barrier; the card keeps its own status line for them.
// Colours come from the sandbox shell's --chat-* variables so a card's own palette
// overrides reach the barrier too. The copy is the signed five-language wording.

const TEXT = {
  "zh-Hant": { title: "這一步沒有完成", notCharged: "沒有扣積分。", unsure: "是否扣積分以對話紀錄為準。", hint: "開著 Agent 模式的話，先關掉再試。", step1: "打開模型選單", step2: "在底部關閉 Agent", retry: "再試一次", resume: "回到遊戲", resumeFailed: "沒能回到遊戲，請再試一次。", siteTitle: "目前無法遊玩", siteBody: "這個站台不能玩這張卡，請按返回鍵回到卡片頁。" },
  "zh-Hans": { title: "这一步没有完成", notCharged: "没有扣积分。", unsure: "是否扣积分以对话记录为准。", hint: "开着 Agent 模式的话，先关掉再试。", step1: "打开模型菜单", step2: "在底部关闭 Agent", retry: "再试一次", resume: "回到游戏", resumeFailed: "没能回到游戏，请再试一次。", siteTitle: "目前无法游玩", siteBody: "这个站台不能玩这张卡，请按返回键回到卡片页。" },
  "en": { title: "This step didn't finish", notCharged: "Nothing was charged.", unsure: "Check the chat history to see whether it was charged.", hint: "If Agent mode is on, turn it off and try again.", step1: "Open the model menu", step2: "Turn off Agent at bottom", retry: "Try again", resume: "Back to game", resumeFailed: "Couldn't get back to the game. Try again.", siteTitle: "Can't play right now", siteBody: "This site can't play this card right now. Use the back button to return." },
  "ja": { title: "完了できませんでした", notCharged: "ポイントは減っていません。", unsure: "消費の有無は会話履歴で確認できます。", hint: "Agentモードがオンなら、オフにしてからもう一度。", step1: "モデル選択を開く", step2: "下部のAgentをオフ", retry: "もう一度", resume: "ゲームに戻る", resumeFailed: "ゲームに戻れませんでした。もう一度お試しください。", siteTitle: "今は遊べません", siteBody: "現在このサイトではこのカードを遊べません。戻るボタンで戻ってください。" },
  "ko": { title: "끝내지 못했어요", notCharged: "포인트는 차감되지 않았어요.", unsure: "차감 여부는 대화 기록을 확인하세요.", hint: "Agent 모드가 켜져 있으면 끄고 다시 시도하세요.", step1: "모델 메뉴 열기", step2: "아래 Agent 끄기", retry: "다시 시도", resume: "게임으로", resumeFailed: "게임으로 돌아가지 못했어요. 다시 시도해 주세요.", siteTitle: "지금은 못 해요", siteBody: "이 사이트에서는 지금 이 카드를 플레이할 수 없어요. 뒤로 가기로 돌아가세요." },
};

// Same mapping as the sandbox shell: zh with hans/cn/sg is Simplified, other zh is
// Traditional, then the base language, then English.
export function barrierLocale(locale) {
  const key = String(locale || '');
  if (TEXT[key]) return key;
  const base = key.split(/[-_]/)[0].toLowerCase();
  if (base === 'zh') return /hans|cn|sg/i.test(key) ? 'zh-Hans' : 'zh-Hant';
  return TEXT[base] ? base : 'en';
}

export const BARRIER_TEXT = TEXT;

const CSS = `
.hr-game-barrier{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--chat-modal-text)}
.hr-game-barrier--site{background:var(--chat-modal-bg);outline:none}
.hr-game-barrier--step{background:color-mix(in srgb,var(--chat-modal-bg) 72%,transparent)}
.hr-game-barrier__box{display:flex;flex-direction:column;gap:12px;box-sizing:border-box;width:min(360px,100%);max-height:100%;overflow:auto}
.hr-game-barrier--site .hr-game-barrier__box{align-items:center;text-align:center}
.hr-game-barrier--step .hr-game-barrier__box{padding:20px;border:1px solid var(--chat-border);border-radius:16px;background:var(--chat-modal-surface);box-shadow:0 12px 32px rgba(0,0,0,.28)}
.hr-game-barrier__icon{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:color-mix(in srgb,var(--chat-modal-muted) 18%,transparent);color:var(--chat-modal-muted)}
.hr-game-barrier__icon svg{width:28px;height:28px}
.hr-game-barrier__title{margin:0;font-size:18px;font-weight:600;line-height:1.35}
.hr-game-barrier__text{margin:0;color:var(--chat-modal-text);text-wrap:balance}
.hr-game-barrier__hint{margin:0;font-size:14px;font-weight:600;text-wrap:balance}
.hr-game-barrier__steps{margin:-4px 0 0;padding:0 0 0 1.4em;font-size:14px}
.hr-game-barrier__steps li{padding:2px 0}
.hr-game-barrier__actions{display:flex;flex-direction:column;gap:8px;margin-top:4px}
.hr-game-barrier__btn{box-sizing:border-box;width:100%;min-height:44px;padding:0 16px;border-radius:999px;font:inherit;font-weight:600;cursor:pointer}
/* The shell has no on-accent variable and white on the light accent is under 3:1, so the
   primary label is the one fixed colour here (6.7-7.0:1 on both default accents). */
.hr-game-barrier__btn--primary{border:0;background:var(--chat-modal-accent);color:#17171c}
.hr-game-barrier__btn--secondary{border:1px solid var(--chat-border);background:transparent;color:var(--chat-modal-text)}
.hr-game-barrier__btn:focus-visible{outline:2px solid var(--chat-modal-accent);outline-offset:2px}
.hr-game-barrier:lang(ja){line-break:strict;word-break:auto-phrase}
.hr-game-barrier:lang(ko){word-break:keep-all}
.hr-game-resume{flex:none;padding:8px 12px;border-top:1px solid var(--chat-border);background:var(--chat-bg);color:var(--chat-text)}
.hr-game-resume__fail{display:flex;align-items:center;gap:6px;margin:0 0 6px;font-size:13px;color:var(--chat-text)}
/* The shell has no warning colour; the dot only marks the line, the text and
   role=alert carry the meaning. Replace it once the shell adds a variable. */
.hr-game-resume__fail::before{content:'';flex:none;width:8px;height:8px;border-radius:50%;background:#e5484d}
.hr-game-resume__btn{display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;width:100%;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid color-mix(in srgb,var(--chat-accent) 55%,transparent);background:color-mix(in srgb,var(--chat-accent) 14%,var(--chat-bg));color:var(--chat-text);font:inherit;cursor:pointer}
.hr-game-resume__btn:disabled{cursor:default}
.hr-game-resume__btn:focus-visible{outline:2px solid var(--chat-accent);outline-offset:2px}
.hr-game-resume__btn svg{flex:none;width:20px;height:20px}
.hr-game-resume__btn[aria-busy="true"] svg{animation:hr-game-resume-spin .9s linear infinite}
.hr-game-resume:lang(ja){line-break:strict;word-break:auto-phrase}
.hr-game-resume:lang(ko){word-break:keep-all}
@media (min-width:700px){.hr-game-resume__btn{width:auto}}
@media (prefers-reduced-motion:reduce){.hr-game-resume__btn[aria-busy="true"] svg{animation:none}}
@keyframes hr-game-resume-spin{to{transform:rotate(360deg)}}`;

const PAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 8h10a4 4 0 0 1 4 4.5l-.6 3.2a2.4 2.4 0 0 1-4.2 1.1L14.6 15H9.4l-1.6 1.8a2.4 2.4 0 0 1-4.2-1.1L3 12.5A4 4 0 0 1 7 8z"/><path d="M8 10.5v3M6.5 12h3"/><path d="M15.5 11.5h.01M17.5 13h.01"/></svg>';
const SPIN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>';
const SITE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>';

let seq = 0;

function node(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function injectCss() {
  if (document.getElementById('hr-game-barrier-css')) return;
  const style = document.createElement('style');
  style.id = 'hr-game-barrier-css';
  style.textContent = CSS;
  document.head.append(style);
}

/**
 * @param {object} o
 * @param {object} o.sdk       the sandbox sdk
 * @param {object} o.game      the game-core instance
 * @param {HTMLElement} o.root the card's stage root; panels are drawn inside it and it is
 *                             put back into the stage when the player returns
 * @param {() => Promise<void>|void} o.mount   mounts the engine again after a return
 * @param {() => void} o.unmount               unmounts the engine
 * @param {() => Promise<void>} [o.onRetry]    re-quotes the unsent step, confirms the cost
 *                                             with the player and runs it
 * @param {string[]} [o.needs] capabilities without which the card cannot be played
 * @param {object} [o.text]    overrides for the barrier copy
 * @param {number} [o.pollMs]  how often the needed capabilities are read again: the host
 *                             can switch contexts on or off while the page is open
 */
export function createBarrier({ sdk, game, root, mount, unmount, onRetry, needs = ['contexts'], text, pollMs = 2000 } = {}) {
  const lang = barrierLocale(sdk?.user?.get?.()?.locale);
  const t = { ...TEXT[lang], ...(text || {}) };
  const offs = [];
  let disposed = false;
  let blocked = false;
  let ready = false;
  let notSent = false;
  let panel = null;
  let resume = null;
  let playable = null;
  let release = () => {};

  injectCss();
  if (!root.hasAttribute('tabindex')) root.tabIndex = -1;

  function clearPanel() {
    if (panel) { panel.remove(); panel = null; }
  }

  function block() {
    if (blocked || disposed) return;
    blocked = true;
    poll();
    playable = new Promise((resolve) => { release = resolve; });
    clearPanel();
    hideResume();
    // Lost while playing: put the engine and its sound away under the panel.
    if (ready) { try { unmount(); } catch { /* nothing mounted */ } }
    panel = node('div', 'hr-game-barrier hr-game-barrier--site');
    panel.lang = lang;
    panel.setAttribute('role', 'alert');
    panel.tabIndex = -1;
    const box = node('div', 'hr-game-barrier__box');
    const icon = node('div', 'hr-game-barrier__icon');
    icon.innerHTML = SITE_ICON;
    box.append(icon, node('h2', 'hr-game-barrier__title', t.siteTitle), node('p', 'hr-game-barrier__text', t.siteBody));
    panel.append(box);
    root.append(panel);
    panel.focus({ preventScroll: true });
  }

  // The capability came back (the host switched it on): drop the panel, let a waiting
  // card continue, and bring a game that was already running back on screen.
  function unblock() {
    if (!blocked || disposed) return;
    blocked = false;
    clearPanel();
    release();
    if (ready) {
      if (sdk.stage.visible()) Promise.resolve().then(mount).catch((error) => { console.warn('[game-barrier] remount failed', error); showResume(true); });
      else showResume(false);
    }
  }

  const missing = () => { const caps = game.capabilities || {}; return needs.some((name) => !caps[name]); };

  function closeStep() {
    if (panel && !blocked) clearPanel();
    if (!blocked) root.focus?.({ preventScroll: true });
  }

  // notCharged: the step was confirmed unsent. canRetry also needs the card's onRetry.
  function showStep(notCharged) {
    const canRetry = notCharged && typeof onRetry === 'function';
    if (blocked || disposed) return;
    clearPanel();
    const id = 'hr-game-barrier-' + (++seq);
    panel = node('div', 'hr-game-barrier hr-game-barrier--step');
    panel.lang = lang;
    panel.dataset.barrier = notCharged ? 'b1' : 'b2';
    const box = node('div', 'hr-game-barrier__box');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', id + '-title');
    box.setAttribute('aria-describedby', id + '-body');
    const title = node('h2', 'hr-game-barrier__title', t.title);
    title.id = id + '-title';
    const body = node('p', 'hr-game-barrier__text', notCharged ? t.notCharged : t.unsure);
    body.id = id + '-body';
    const steps = node('ol', 'hr-game-barrier__steps');
    steps.append(node('li', '', t.step1), node('li', '', t.step2));
    const actions = node('div', 'hr-game-barrier__actions');
    const back = node('button', 'hr-game-barrier__btn ' + (canRetry ? 'hr-game-barrier__btn--secondary' : 'hr-game-barrier__btn--primary'), t.resume);
    back.type = 'button';
    back.addEventListener('click', closeStep);
    if (canRetry) {
      const again = node('button', 'hr-game-barrier__btn hr-game-barrier__btn--primary', t.retry);
      again.type = 'button';
      again.addEventListener('click', retry);
      actions.append(again);
    }
    actions.append(back);
    box.append(title, body, node('p', 'hr-game-barrier__hint', t.hint), steps, actions);
    panel.append(box);
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeStep(); } });
    root.append(panel);
    actions.firstElementChild.focus({ preventScroll: true });
  }

  async function retry() {
    closeStep();
    try {
      await onRetry();
    } catch (error) {
      // The retry may have reached the chat before it failed, so nothing is promised.
      console.warn('[game-barrier] retry failed', error);
      notSent = false;
      showStep(false);
    }
  }

  function hideResume() {
    if (resume) { resume.remove(); resume = null; }
  }

  function showResume(failed) {
    if (blocked || disposed) return;
    hideResume();
    resume = node('div', 'hr-game-resume');
    resume.lang = lang;
    if (failed) {
      const fail = node('p', 'hr-game-resume__fail', t.resumeFailed);
      fail.setAttribute('role', 'alert');
      resume.append(fail);
    }
    const button = node('button', 'hr-game-resume__btn');
    button.type = 'button';
    button.innerHTML = PAD_ICON;
    button.append(t.resume);
    button.addEventListener('click', reopen);
    resume.append(button);
    const composer = document.querySelector('[data-chat="composer"]');
    if (composer && composer.parentNode) composer.before(resume);
    else (document.querySelector('[data-chat="root"]') || document.body).append(resume);
    button.focus({ preventScroll: true });
  }

  // Back can land at any await below, so every mount checks the stage is still open.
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
      await mount();
      if (!sdk.stage.visible()) { unmount(); showResume(false); return; }
    } catch (error) {
      console.warn('[game-barrier] resume failed', error);
      try { unmount(); } catch { /* nothing mounted */ }
      sdk.stage.close();
      showResume(true);
      return;
    }
    hideResume();
    root.focus?.({ preventScroll: true });
  }

  const listen = (type, fn) => { const off = game.on(type, (e) => { if (!disposed) fn(e); }); if (typeof off === 'function') offs.push(off); };
  listen('capability:missing', (e) => { if (needs.includes(e.capability)) block(); });
  listen('turn:step', (row) => { if (row.channel === 'main' && row.delivery === 'not_sent') notSent = true; });
  // The unsent row arrives while the turn is still closing; retrying is only safe after it.
  listen('turn:done', () => { if (notSent) { notSent = false; showStep(true); } });
  listen('turn:needs-attention', (row) => {
    if (row.error === 'newer_progress') { notSent = false; reloadNewer(); return; }
    if (row.channel === 'main') { notSent = false; showStep(false); }
  });

  // Another page already went further in this game, so this page stops and must load
  // that progress. The turn that found it still holds the game for a moment, and restore
  // answers false until it lets go; a missing save ends the wait (the card handles it).
  let reloading = false;
  async function reloadNewer() {
    if (reloading || typeof game.save?.restore !== 'function') return;
    reloading = true;
    let missing = false;
    const off = game.on('save:missing', () => { missing = true; });
    try {
      for (let i = 0; i < 50 && !disposed && !missing; i++) {
        await new Promise((r) => setTimeout(r, i ? 100 : 0));
        if (await game.save.restore().catch(() => false)) break;
      }
    } finally {
      if (typeof off === 'function') off();
      reloading = false;
    }
  }
  sdk.on?.('stage:close', () => { if (ready && !disposed) showResume(false); });
  sdk.on?.('dispose', () => dispose());

  // Re-reading starts once there is something to act on: a running engine to put away,
  // or a panel to lift. Not during boot, so an engine's preload has no extra timer.
  let timer = null;
  function poll() {
    if (timer || disposed || !needs.length) return;
    timer = setInterval(() => { if (missing()) block(); else unblock(); }, pollMs);
  }

  if (missing()) block();

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearInterval(timer);
    for (const off of offs) off();
    hideResume();
    clearPanel();
  }

  return {
    get blocked() { return blocked; },
    // Resolves once the card can be played: at once, or when the host turns the
    // needed capability on. Load the engine after it.
    whenPlayable() { return blocked ? playable : Promise.resolve(); },
    // Call once the engine is mounted the first time; back during boot closes the
    // stage before that, so the engine is put away and the return entry shown.
    mounted() {
      if (disposed || blocked) return;
      ready = true;
      poll();
      if (!sdk.stage.visible()) { unmount(); showResume(false); }
    },
    dispose,
  };
}
