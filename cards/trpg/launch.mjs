import { definition, skills, outcomes, weakness, check, walkable } from './game.mjs';
import { tabletop } from './scene.mjs';
import { offer, recover, observeTurn, needsReload, openBoard } from './quote.mjs';
import css from './style.mjs';

const manifest = /*hr:manifest*/ { version: 1, assets: {} } /*/hr:manifest*/;
const engine = /*hr:engine*/ 'three' /*/hr:engine*/;
const sdk = window.sdk;

import { localize, messages } from './language.mjs';
const {
  locale,
  ui,
  t,
  waitMessage,
  names,
  effects,
  hostLines: lines,
  examples: prompts,
  card: { scenes },
} = localize(sdk?.user?.get?.()?.locale || navigator.language);
const markup = `
<section class="sheet">
  <header><div><b>${ui.title}</b><small></small></div><span class="hearts"></span><button class="rules" aria-expanded="false">${ui.rules}</button></header>
  <div class="view"><div class="playfield"></div></div>
  <div class="hint"></div>
  <div class="panel">
    <div class="voice">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="47" fill="#203548" stroke="#ad7546" stroke-width="4"/>
        <path fill="#ddd8c6" d="M24 40Q9 55 20 65L13 73L35 75L50 96L72 77L85 75L80 66Q89 51 76 39"/>
        <path fill="#ffc38f" d="M26 45Q48 36 74 43L70 65Q46 80 30 65Z"/>
        <path fill="#624586" stroke="#342649" stroke-width="3" d="M17 42L28 34L50 3L78 14L66 19L72 33L87 43Q49 51 17 42Z"/>
        <path d="M26 35Q53 42 73 34" fill="none" stroke="#ebb458" stroke-width="5"/>
        <path fill="#ffdb75" d="M47 21L52 30L61 33L52 37L47 45L42 37L33 33L42 30Z"/>
        <path d="M32 49L45 53M55 53L68 49" stroke="#432338" stroke-width="4"/>
        <path fill="#432338" d="M35 55h6v7h-6zM59 55h6v7h-6zM44 77Q49 62 56 77Z"/>
        <path fill="#fff3dc" d="M50 62Q36 60 22 74Q39 77 50 68Q62 77 78 74Q67 60 50 62"/>
        <path fill="#82ecf5" d="M76 45Q64 65 76 64Q87 65 76 45"/>
      </svg>
      <div><b>${ui.host}</b><div class="say" role="status"></div></div>
    </div>
    <div class="planning">
      <textarea disabled aria-label="${ui.inputAria}" maxlength="60" rows="${locale === 'en' ? 3 : 2}" autocomplete="off"></textarea>
      <div class="strip"><span></span>${skills.map((skill) => '<button>' + t('stickerBtn', { skill: names[skill] }) + '</button>').join('')}</div>
    </div>
    <button class="secondary" hidden>${ui.peek}</button>
    <div class="peek"></div>
    <div class="pricing" hidden>${ui.retryHint}</div>
    <button class="primary" disabled>${ui.setup}</button>
    <div class="checkHint" hidden>${ui.reconcileHint}</div>
    <div class="ledger" role="status"></div>
    <button class="abandon" hidden>${ui.abandon}</button>
    <button class="finish" hidden>${ui.finishLocal}</button>
  </div>
  <div class="help" hidden>
    <p>${ui.help1}</p>
    <p>${ui.help2}</p>
    <p>${ui.help3}</p>
    <p>${ui.help4}</p>
  </div>
</section>`;

async function open(root) {
  const style = document.createElement('style');
  style.textContent = css;
  root.innerHTML = markup;
  root.append(style);
  const find = (sel) => root.querySelector(sel);
  const host = find('.playfield'),
    say = find('.say'),
    hint = find('.hint'),
    input = find('textarea');
  const primary = find('.primary'),
    finish = find('.finish'),
    pricing = find('.pricing'),
    peek = find('.peek'),
    more = find('.secondary'),
    abandon = find('.abandon'),
    checkHint = find('.checkHint'),
    ledger = find('.ledger');
  const stickers = [...root.querySelectorAll('.strip button')];
  const load = (key) => import(manifest.assets[key].url);
  const [{ createGame }, { createBarrier }] = await Promise.all([load('core'), load('barrier')]);
  const game = createGame(definition(locale), sdk, { assetManifest: manifest });
  let adapter,
    ready = false,
    busy = false,
    flying = false,
    restoring = false,
    missing = false,
    recovery = false,
    checking = false,
    recoveryText = ui.unconfirmed,
    review = false;
  let ticket = null,
    timer,
    expiry,
    checkPending = true,
    reestimate = false,
    revision = 0,
    queued = Promise.resolve(),
    notice = '',
    route = 0;
  const scene = tabletop({ move, roll, landed, canvasAria: ui.canvasAria });
  const header = find('header');
  const positionStrip = () => {
    root.style.setProperty('--hr-game-strip-top', header.offsetTop + header.offsetHeight + 'px');
  };
  const layout = new ResizeObserver(positionStrip);
  layout.observe(root);
  layout.observe(header);
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount: async () => {
      await adapter.mount(host, game);
      flying = false;
      draw();
    },
    unmount: () => adapter?.unmount(),
    onStripChange: () => {
      positionStrip();
      adapter?.resize();
    },
    onNewGame: () => {
      if (missing) return startFresh(false);
    },
  });
  // Full stage hides the platform's back button: this is the way back to the chat.
  header.prepend(barrier.closeButton({ className: 'back' }));
  const stale = () => needsReload(game);
  const blocked = () => stale() || !ready || busy || flying || restoring || missing || recovery || barrier.blocked;

  function invalidate() {
    clearTimeout(timer);
    clearTimeout(expiry);
    revision++;
    ticket = null;
    pricing.hidden = true;
    primary.disabled = true;
  }
  function quote() {
    invalidate();
    if (blocked() || game.state.phase !== 'plan') return;
    const action = input.value.trim(),
      version = revision;
    if (!action) {
      primary.textContent = ui.needAction;
      return;
    }
    if (!game.capabilities.saves) {
      primary.textContent = ui.noSave;
      return;
    }
    if (reestimate) {
      primary.textContent = ui.reestimate;
      primary.disabled = false;
      return;
    }
    primary.textContent = ui.estimating;
    timer = setTimeout(() => {
      // Core holds one proposed quote. Serialize plans so an old response
      // cannot overwrite a newer, visible offer.
      queued = queued.then(async () => {
        if (version !== revision) return;
        try {
          const next = await offer(game, action);
          if (version !== revision) return;
          if (!next.valid(input.value.trim())) throw new Error('Expired');
          ticket = next;
          if (next.max == null) {
            pricing.hidden = true;
            primary.textContent = ui.declareExpected.split(' · ')[0];
          } else {
            pricing.hidden = false;
            primary.textContent = t(next.expected == null ? 'declareMax' : 'declareExpected', {
              n: next.expected,
              max: next.max,
            });
          }
          primary.disabled = false;
          if (next.expires)
            expiry = setTimeout(
              () => {
                if (version === revision) quote();
              },
              Math.min(2147483647, Math.max(1, Date.parse(next.expires) - Date.now())),
            );
        } catch (error) {
          if (version !== revision) return;
          const wait = waitMessage(error);
          if (wait || error?.code === 'INSUFFICIENT') {
            reestimate = true;
            ledger.textContent = wait || ui.insufficient;
          }
          primary.textContent = reestimate ? ui.reestimate : ui.quoteFail;
          primary.disabled = false;
        }
      });
    }, 450);
  }

  function draw() {
    finish.hidden = blocked() || Boolean(game.state.over);
    if (stale()) {
      invalidate();
      find('.voice').classList.remove('busy');
      say.textContent = game.locked === 'newer_progress' ? ui.newerProgress : ui.progressUnverified;
      hint.textContent = ui.paused;
      primary.setAttribute('aria-busy', 'false');
      for (const control of [primary, abandon, more, checkHint, find('.planning')])
        control.hidden = true;
      peek.textContent = ledger.textContent = '';
      return;
    }
    if (flying) {
      primary.disabled = true;
      primary.textContent = ui.rolling;
      say.textContent = ui.sayRoll;
      return;
    }
    const s = game.state;
    const plan = !restoring && s.phase === 'plan' && !missing && !recovery;
    find('small').textContent = t(s.wins >= 2 ? 'statusDone' : 'statusOpen', {
      act: s.act,
      scene: scenes[s.act - 1],
      wins: s.wins,
    });
    find('.hearts').textContent = '♥'.repeat(s.hp) + '♡'.repeat(3 - s.hp);
    find('.hearts').setAttribute('aria-label', t('heartsAria', { hp: s.hp }));
    find('.planning').hidden = !plan;
    find('.voice').classList.toggle('busy', busy);
    more.hidden = restoring || s.phase !== 'reveal' || flying || missing || recovery;
    peek.textContent = '';
    primary.disabled = blocked();
    if (!ready) return;
    // An unconfirmed charge can outlive the journal when no admission was found.
    const canCheck = recovery && (checking || Boolean(game.turn.pending()));
    abandon.hidden = !recovery || restoring || missing;
    primary.hidden = missing || (!abandon.hidden && !canCheck);
    checkHint.hidden = abandon.hidden || !canCheck;
    abandon.disabled = busy;
    primary.setAttribute('aria-busy', String(checking));
    if (restoring) {
      say.textContent = ui.loadingSay;
      hint.textContent = ui.paused;
      primary.textContent = ui.loading;
    } else if (missing) {
      say.textContent = '';
      hint.textContent = ui.paused;
    } else if (recovery) {
      say.textContent = canCheck ? recoveryText : ui.unconfirmed;
      hint.textContent = ui.paused;
      primary.textContent = checking ? ui.reconciling : ui.reconcile;
      primary.disabled = busy;
    } else if (busy) {
      say.textContent = ui.rewrite;
      primary.textContent = ui.writing;
    } else if (s.phase === 'report') {
      hint.textContent = ui.finishTitle;
      const summary = document.createElement('div');
      summary.className = 'summary';
      for (const label of [
        t('finishActs', { acts: s.report.length, max: scenes.length }),
        t('finishWins', { wins: s.wins }),
        t('finishHearts', { hp: s.hp }),
      ]) {
        const item = document.createElement('span');
        item.textContent = label;
        summary.append(item);
      }
      say.replaceChildren(summary);
      peek.textContent = s.report.length
        ? s.report.map(({ act, face, outcome }) =>
            t('finishRow', { act, scene: scenes[act - 1], face, outcome: names[outcome] }),
          ).join('\n')
        : ui.finishEmpty;
      primary.textContent = ui.finishAgain;
    } else if (plan) {
      say.textContent = s.backup ? messages[s.backup].card.fallback.miss : lines[s.act - 1];
      hint.textContent = [
        notice || ui.planHint,
        t('steps', { n: s.steps }),
        s.shield ? ui.shield : '',
        s.penalty ? ui.penalty : '',
        weakness(s) ? t('weak', { skill: names[weakness(s)] }) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      input.placeholder = t('placeholder', { example: prompts[s.act - 1] });
      find('.strip').hidden = !s.stickers;
      find('.strip span').textContent = t('stickers', { n: s.stickers });
      stickers.forEach((b, i) => b.setAttribute('aria-pressed', String(s.sticker === skills[i])));
      quote();
    } else if (s.phase === 'throw') {
      const c = check(s);
      hint.textContent = notice || ui.throwHint;
      say.textContent = t('throwSay', { skill: names[c.skill], difficulty: c.difficulty, bonus: c.bonus });
      primary.textContent = ui.rollBtn;
    } else {
      const r = s.last;
      if (s.phase === 'end') {
        hint.textContent = ui.endHint;
        say.textContent = ui.endSay;
      } else {
        const card = r.hand[r.outcome];
        const base = t('revealHint', {
          outcome: names[r.outcome],
          face: r.face,
          bonus: r.bonus,
          difficulty: r.difficulty,
          block: names[card.block],
        });
        hint.textContent = r.protectedRoll ? t('revealShield', { base }) : base;
        say.textContent = card.line + (r.rescue ? ' ' + ui.rescue : '');
        more.textContent = review ? ui.peekClose : ui.peek;
        if (review)
          peek.textContent = outcomes
            .filter((k) => k !== r.outcome)
            .map((k) => t('peekLine', { outcome: names[k], line: r.hand[k].line, block: names[r.hand[k].block] }))
            .join('\n');
      }
      primary.textContent = s.over ? (s.over === 'won' ? ui.wonAgain : ui.lostAgain) : ui.nextAct;
    }
    // Opening the action panel changes the board height before ResizeObserver runs.
    adapter.resize();
    input.disabled = !plan || blocked();
  }

  function move(to) {
    const s = game.state;
    if (blocked() || !Number.isInteger(to) || to < 0 || to > 24 || s.phase !== 'plan') return;
    if (!walkable(s, to)) {
      hint.textContent = t(s.steps ? 'blockedStep' : 'noSteps', { name: names[s.board[to]] });
      return;
    }
    notice = effects[s.board[to]] || t('arrive', { name: names[s.board[to]] });
    if (game.dispatch('move', { to }).ok && game.state.over) save();
  }
  function roll(outside) {
    if (blocked() || game.state.phase !== 'throw') return;
    flying = true;
    if (!outside && !game.dispatch('roll', {}).ok) {
      flying = false;
      draw();
      return;
    }
    scene.toss(outside, game.state.last?.face);
    draw();
    if (!outside) save();
  }
  function landed(outside) {
    flying = false;
    notice = outside ? ui.outside : '';
    draw();
  }
  function save() {
    const at = route;
    game.save
      .checkpoint()
      .catch(() => null)
      .then((r) => {
        if (at !== route || !ready) return;
        if (stale()) draw();
        else if (!r?.ok) ledger.textContent += ui.saveFail;
      });
  }
  function receipt(result) {
    if (!result) return;
    const row = result.rows.at(-1);
    recovery = !row || row.settled !== true || result.charged == null || row.status === 'unknown';
    const wait = waitMessage(row);
    reestimate = !recovery && row.status === 'stopped';
    if (recovery) {
      ledger.textContent = wait;
      return;
    }
    if (wait) {
      ledger.textContent = wait + '\n' + t('receiptApplied', { n: result.charged });
      return;
    }
    ledger.textContent =
      row.error === 'INSUFFICIENT' && result.charged === 0
        ? ui.insufficient
        : t(
            row.status === 'fallback'
              ? 'receiptNoValid'
              : row.status === 'applied'
                ? 'receiptApplied'
                : 'receiptNotDone',
            { n: result.charged },
          );
    if (game.state.phase === 'throw' || row?.status === 'fallback') input.value = '';
  }
  function afterRestore() {
    if (!stale() && !busy && !restoring && ready && checkPending) {
      checkPending = false;
      if (game.turn.pending()) return run(() => recover(game));
    }
    draw();
  }
  async function run(task, { abandon = false } = {}) {
    if (stale()) return;
    const at = route;
    busy = true;
    if (!recovery) recoveryText = ui.unconfirmed;
    invalidate();
    draw();
    try {
      const { result, locked, pending } = await observeTurn(game, task);
      if (at !== route || locked) return;
      if (abandon) {
        recovery = pending;
        ledger.textContent = pending ? '' : ui.noResend;
      } else receipt(result);
    } catch (error) {
      const wait = waitMessage(error);
      if (at === route && (wait || error?.code === 'INSUFFICIENT')) {
        reestimate = true;
        ledger.textContent = wait || ui.insufficient;
      } else if (
        at === route &&
        ['Quote changed', 'Turn quote is stale', 'Cannot store pending turn baseline',
          'A paid turn requires durable pending storage'].includes(error?.message)
      ) {
        ledger.textContent = t('receiptNotDone', { n: 0 });
      } else if (at === route) {
        recovery = true;
        ledger.textContent = '';
      }
    } finally {
      if (at === route) {
        if (recovery && checking) recoveryText = ui.reconcileUnknown;
        if (recovery && abandon) recoveryText = ui.abandonUnknown;
        checking = false;
      }
      busy = false;
      afterRestore();
    }
  }
  abandon.onclick = () => {
    if (stale() || !ready || !recovery || busy || restoring || barrier.blocked) return;
    return run(() => game.turn.cancel(), { abandon: true });
  };
  function startFresh(checkpoint = true) {
    if (stale() || !ready || busy || flying || restoring || barrier.blocked) return false;
    if (!game.save.startNew()) {
      missing = true;
      draw();
      return false;
    }
    ledger.textContent = '';
    // A fresh chat can still have inherited history. Don't checkpoint over it.
    if (checkpoint) save();
    return true;
  }
  primary.onclick = () => {
    if (missing || stale() || !ready || busy || flying || restoring || barrier.blocked) return;
    const s = game.state;
    if (recovery) {
      checking = true;
      ledger.textContent = '';
      return run(() => recover(game, { manual: true }));
    }
    if (s.over) {
      if (!startFresh() && !stale()) barrier.offerRestore();
    } else if (s.phase === 'plan') {
      if (reestimate) {
        reestimate = false;
        ledger.textContent = '';
        return quote();
      }
      const confirmed = ticket;
      if (!confirmed?.valid(input.value.trim())) return quote();
      notice = '';
      return run(() => confirmed.run(input.value.trim()));
    } else if (s.phase === 'throw') roll(false);
    else {
      review = false;
      notice = '';
      game.dispatch('next', {});
    }
  };
  input.oninput = quote;
  stickers.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (!blocked()) game.dispatch('sticker', { skill: skills[i] });
      }),
  );
  finish.onclick = () => {
    if (blocked() || game.state.over) return;
    invalidate();
    input.value = '';
    ledger.textContent = '';
    if (game.dispatch('retire', {}).ok) save();
  };
  more.onclick = () => {
    if (blocked()) return;
    review = !review;
    draw();
  };
  find('.rules').onclick = () => {
    const help = find('.help');
    help.hidden = !help.hidden;
    find('.rules').setAttribute('aria-expanded', String(!help.hidden));
    if (!help.hidden) help.scrollIntoView({ block: 'nearest' });
  };
  game.on('state:change', (e) => {
    if (e.reason === 'restore') {
      checkPending = !busy || restoring || missing;
      invalidate();
      // A manual check can adopt its baseline while the request is still busy.
      if (checkPending) {
        recovery = false;
        ledger.textContent = '';
      }
      restoring = false;
      missing = false;
      reestimate = false;
      notice = '';
      review = false;
      flying = false;
      input.value = '';
      return afterRestore();
    }
    draw();
  });
  for (const event of ['conversation:switch', 'back'])
    sdk.on(event, () => {
      route++;
      reestimate = false;
      checkPending = false;
      invalidate();
      flying = false;
      restoring = true;
      missing = false;
      recovery = false;
      checking = false;
      recoveryText = ui.unconfirmed;
      input.value = '';
      ledger.textContent = '';
      review = false;
      draw();
    });
  sdk.on('dispose', () => {
    ready = false;
    invalidate();
    layout.disconnect();
    barrier.dispose();
  });
  game.on('turn:needs-attention', () => {
    if (ready && stale()) draw();
  });
  game.on('save:missing', () => {
    // An unsuccessful optional restore leaves the current board playable.
    if (!restoring) return;
    restoring = false;
    missing = true;
    if (ready) draw();
  });
  const openingRoute = route;
  restoring = true;
  await openBoard(game, barrier, () => openingRoute === route);
  const { THREE, createThreeAdapter } = await load('engine/' + engine);
  adapter = createThreeAdapter({ THREE, sdk, scene });
  await adapter.mount(host, game);
  barrier.mounted();
  ready = true;
  if (openingRoute !== route && missing && !barrier.restoreOffered && !stale()) {
    // Navigation during the first mount has no automatic onNewGame callback.
    barrier.offerRestore();
  }
  afterRestore();
}

if (sdk?.stage) {
  sdk.stage.open('full');
  const root = document.createElement('div');
  root.className = 'trpg';
  root.lang = locale;
  sdk.stage.el().replaceChildren(root);
  open(root).catch(() => {
    root.textContent = ui.loadFail;
  });
}
