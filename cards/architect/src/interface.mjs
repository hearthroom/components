import { doorQuotes, isLimited } from './door.mjs';
import { promiseStatus, tally } from './game.mjs';
import { boast, t, strings, translated, locale } from './copy.mjs';
const { guesses, verdicts, presets } = strings;
import { icon, arrows, portrait, envelope, sound, muted } from './art.mjs';

function waitMessage(seconds) {
  return Number.isSafeInteger(seconds) && seconds > 0 ? t('waitSeconds', { n: seconds }) : t('tryLater');
}
function add(parent, tag, cls = '', text = '') {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
function showBoast(parent, s) {
  const text = boast(translated(s, 'promise'));
  if (locale === 'ja') {
    parent.textContent = strings.vow;
    add(parent, 'span', 'quoted', text.slice(strings.vow.length));
  } else parent.textContent = text;
  const fact = promiseStatus(s);
  if (fact) add(parent, 'span', fact.broken ? 'fact broken' : 'fact', '・' + strings.judges[fact.key]);
}
function button(parent, text, fn, cls = '') {
  const el = add(parent, 'button', cls, text);
  el.type = 'button';
  el.addEventListener('click', fn);
  return el;
}
export function interfaceFor({ root, sdk, game, adapter, scene, barrier }) {
  const sky = add(root, 'div', 'sky');
  sky.setAttribute('aria-hidden', 'true');
  for (let i = 1; i < 106; i++) {
    const size = i % 7 ? 1 + (i % 3) : 9;
    add(sky, 'i', size === 9 ? 'star' : '').style.cssText =
      'left:' +
      ((i * 41.35) % 100) +
      '%;top:' +
      ((i * i * 19.11) % 100) +
      '%;width:' +
      size +
      'px;height:' +
      size +
      'px';
  }
  const world = add(root, 'div', 'world');
  const header = add(world, 'header');
  add(header, 'b', '', t('title'));
  const tools = add(header, 'div', 'row');
  const end = button(tools, t('endRun'), confirmEnd, 'end');
  end.setAttribute('aria-label', t('endRunAria'));
  const guide = button(tools, '?', instructions, 'ico');
  guide.setAttribute('aria-label', t('guide'));
  const volume = button(
    tools,
    '',
    () => {
      scene.activate();
      adapter.setMuted(!adapter.muted);
      audio();
    },
    'ico',
  );
  function audio() {
    volume.innerHTML = icon(adapter.muted ? muted : sound);
    volume.setAttribute('aria-label', t(adapter.muted ? 'sound' : 'mute'));
  }
  audio();
  const info = add(world, 'div', 'row info');
  const room = add(info, 'strong'),
    turns = add(info, 'span'),
    score = add(info, 'span');
  const ribbon = add(world, 'div', 'ribbon'),
    promise = add(ribbon, 'span'),
    seal = add(ribbon, 'div', 'seal');
  seal.innerHTML = envelope;
  const bet = add(seal, 'span');
  const view = add(world, 'div', 'view'),
    host = add(view, 'div', 'host');
  const help = button(view, t('help'), () => game.dispatch('rescue', {}), 'help');
  const hint = add(world, 'div', 'hint');
  const voice = add(world, 'div', 'voice');
  add(voice, 'div', 'face').innerHTML = portrait;
  const body = add(voice, 'div'),
    name = add(body, 'div', 'label'),
    line = add(body, 'div', 'words');
  line.setAttribute('aria-live', 'polite');
  const actions = add(world, 'div', 'controls');
  for (const action of ['left', 'near', 'flip', 'away', 'right']) {
    const btn = button(actions, '', () => move(action), action === 'flip' ? 'primary' : '');
    btn.innerHTML = icon(arrows[action]);
    add(btn, 'span', '', t(action));
    btn.dataset.action = action;
  }
  const status = add(world, 'div', 'receipt');
  const overlay = add(root, 'div', 'overlay'),
    sheet = add(overlay, 'div', 'sheet');
  // Full stage hides the platform's back button: this is the way back to the chat. A
  // sheet makes the world inert, so the sheet's overlay carries the same button.
  if (barrier) {
    header.prepend(barrier.closeButton({ className: 'ico back', onClose: save }));
    overlay.prepend(barrier.closeButton({ className: 'ico back', onClose: save }));
  }
  overlay.hidden = true;
  sheet.tabIndex = -1;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  let active = false,
    initialized = false,
    missing = false,
    mode = '',
    last = performance.now(),
    timer,
    receipt = '',
    failure = '',
    draft = '',
    form,
    route = 0;

  const gate = doorQuotes(game, locale, estimate, finish, sdk);
  function modal(kind) {
    mode = kind;
    world.inert = !!kind;
    world.style.visibility = kind === 'reload' ? 'hidden' : '';
    overlay.hidden = !kind;
    sheet.replaceChildren();
    overlay.scrollTop = 0;
    if (kind) {
      sheet.focus({ preventScroll: true });
      clearTimeout(timer);
    }
  }
  function finishLocal() {
    if (!active || gate.running || game.turn.pending()) return;
    gate.close();
    receipt = failure = draft = '';
    game.dispatch('finishLocal', {});
  }
  function confirmEnd() {
    if (!active || mode || gate.running || game.state.phase !== 'play') return;
    modal('end');
    add(sheet, 'h2', '', t('endRunAria'));
    add(sheet, 'div', 'line', t('earlyNote', { n: game.state.index + 1 }));
    button(sheet, t('finishLocal'), finishLocal, 'primary');
    button(sheet, t('close'), () => {
      modal('');
      draw();
      end.focus();
    });
  }
  function instructions() {
    if (!active || mode) return;
    modal('guide');
    add(sheet, 'h2', '', t('guide'));
    add(sheet, 'div', 'line', t('rules'));
    button(
      sheet,
      t('close'),
      () => {
        modal('');
        draw();
        guide.focus();
      },
      'primary',
    );
  }
  function move(action) {
    if (
      !active ||
      mode ||
      scene.moving ||
      game.state.phase !== 'play' ||
      host.querySelector('canvas') == null
    )
      return;
    scene.activate();
    const now = performance.now(),
      dt = Math.min(3600000, Math.max(0, Math.round(now - last)));
    if (game.dispatch('tilt', { action, dt }).ok) last = now;
  }
  function save() {
    if (!active || missing || gate.running || !initialized || game.turn.pending()) return;
    const id = route;
    game.save.checkpoint().then((r) => {
      if (id === route && !r.ok) {
        status.hidden = false;
        status.textContent = t('saveError');
      }
    });
  }
  function draw() {
    if (!active || missing || gate.running) return;
    clearTimeout(timer);
    const s = game.state,
      r = tally(s.history);
    room.textContent = t('room', { n: s.index + 1 });
    turns.textContent = t('turns', { n: s.stats.turns });
    score.textContent = t('score', { p: r.player, a: r.architect });
    showBoast(promise, s);
    bet.textContent = s.seal.opened ? t('opened') + guesses[s.seal.kind] : t('sealed');
    help.hidden = !s.idle;
    help.disabled = s.phase !== 'play';
    name.textContent = t(s.board.hit ? 'crushed' : 'architect');
    line.textContent = translated(s, 'line');
    voice.classList.toggle('hit', s.board.hit);
    hint.textContent = t(s.board.open ? 'exit' : s.index === 0 && !s.stats.turns ? 'tutorial' : 'goal');
    status.textContent = receipt;
    status.hidden = !receipt;
    // A legacy unfinished turn can precede its local room snapshot. Keep
    // the door locked until the player checks it, even on the initial board.
    if (game.turn.pending()) {
      failure ||= t('unknown');
      if (mode !== 'door') door(s);
      return;
    }
    if (s.phase === 'play') {
      // The new subtitle and receipt can change the room's height on this same turn.
      adapter.resize();
      if (mode && mode !== 'guide' && mode !== 'end') modal('');
      if (!s.idle && !mode)
        timer = setTimeout(() => {
          if (active && !mode) game.dispatch('idle', {});
        }, 15000);
    } else if (s.phase === 'door' && mode !== 'door' && !gate.running) door(s);
    else if (s.phase === 'report' && mode !== 'report') report(s);
  }
  function checkButton() {
    add(sheet, 'div', 'line', t('reconcileHint'));
    form.reconcile = button(sheet, t('reconcile'), () => gate.reconcile(), 'primary');
    form.reconcile.dataset.reconcile = 'true';
  }
  function door(s) {
    modal('door');
    form = {};
    if (s.phase !== 'door') {
      // The initial board is only a placeholder until manual recovery.
      world.style.visibility = 'hidden';
      add(sheet, 'div', 'alert', failure);
      checkButton();
      return;
    }
    const final = s.index === 3;
    add(sheet, 'h2', '', s.stats.rescue ? t('rescued') : t('door', { n: s.index + 1 }));
    add(sheet, 'div', 'label', guesses[s.seal.kind] + ' · ' + t(s.seal.opened ? 'opened' : 'lost'));
    showBoast(add(sheet, 'div', 'line'), s);
    form.fields = [];
    if (!final) {
      const label = add(sheet, 'label', '', t('next'));
      label.htmlFor = 'inv-pledge';
      const field = add(sheet, 'textarea');
      field.id = label.htmlFor;
      field.rows = 2;
      field.placeholder = t('hint');
      field.value = draft;
      form.field = field;
      form.fields.push(field);
      field.oninput = () => {
        field.value = Array.from(field.value).slice(0, 50).join('');
        draft = field.value;
        gate.edit(draft);
      };
      const choices = add(sheet, 'div', 'choices');
      for (const text of presets)
        form.fields.push(
          button(choices, text, () => {
            draft = field.value = text;
            gate.edit(text);
          }),
        );
    }
    form.cost = add(sheet, 'div', 'receipt');
    form.cost.setAttribute('role', 'status');
    form.confirm = button(sheet, t(final ? 'inspect' : 'enter'), () => gate.accept(), 'primary');
    form.retry = button(sheet, t('retry'), () => gate.edit(form.field?.value || '', true));
    form.local = button(sheet, t('finishLocal'), finishLocal);
    form.local.dataset.finish = 'local';
    form.alert = add(sheet, 'div', 'alert', failure);
    form.alert.hidden = !failure;
    if (failure) {
      estimate({ status: 'error' });
      form.cost.hidden = true;
      if (game.turn.pending()) {
        form.retry.hidden = true;
        form.confirm.hidden = true;
        checkButton();
        for (const el of form.fields) el.disabled = true;
      }
    } else gate.edit(draft, true);
  }
  function estimate({ status, quote, retryAfter }) {
    if (mode !== 'door') return;
    if (status === 'reconciling') {
      if (form.reconcile) {
        form.reconcile.disabled = true;
        form.reconcile.textContent = t('reconciling');
      }
      return;
    }
    const busy = status === 'running';
    form.local.hidden = busy || !!game.turn.pending();
    form.local.disabled = form.local.hidden;
    form.cost.hidden = false;
    if (status === 'waiting' || status === 'empty') {
      failure = '';
      form.alert.hidden = true;
    }
    if (status === 'limited') {
      failure = t('error') + ' ' + waitMessage(retryAfter);
      form.cost.textContent = failure;
    } else if (status === 'ready' && !quote) {
      form.cost.textContent = '';
    } else {
      form.cost.textContent = quote
        ? t('cost', { n: quote.expectedCharge, max: quote.maxCharge })
        : t(status);
    }
    form.retry.hidden = !['error', 'insufficient', 'limited'].includes(status);
    form.confirm.disabled = status !== 'ready';
    for (const el of form.fields) el.disabled = busy;
    if (busy) {
      failure = '';
      form.alert.hidden = true;
    }
  }
  function finish(result) {
    if (missing || mode === 'reload') return;
    if (result?.abandoned) {
      if (active) enter();
      return;
    }
    const rows = result?.rows || [],
      known = rows.length && rows.every((r) => r.settled === true && Number.isSafeInteger(r.charged));
    const note = known ? t('charged', { n: rows.reduce((n, r) => n + r.charged, 0) }) : t('unknown');
    const s = game.state;
    const atDoor = s.phase === 'door' || !!game.turn.pending();
    failure = '';
    if (atDoor) {
      if (result?.saveFailed) failure = t('saveError');
      else if (result?.refused) failure = t('failed');
      else failure = known ? t('failed') + note : t('unknown');
    }
    const lastRow = rows.at(-1);
    if (atDoor && known && lastRow.error === 'INSUFFICIENT') failure = t('insufficient');
    if (atDoor && isLimited(lastRow?.error)) {
      failure = [known ? t('failed') : t('unknown'), known ? note : '', waitMessage(lastRow.retryAfter)]
        .filter(Boolean)
        .join(' ');
    }
    receipt = (
      (s.offline ? t('noAnswer') + ' ' + t('fallback') : s.replaced ? t('replaced') : '') +
      ' ' +
      note
    ).trim();
    if (active) {
      if (atDoor || s.phase !== 'play') modal('');
      draw();
    }
  }
  function report(s) {
    modal('report');
    const r = tally(s.history);
    add(sheet, 'div', 'label', t('report'));
    add(
      sheet,
      'h2',
      '',
      t(r.player === r.architect ? 'tie' : r.player > r.architect ? 'won' : 'defeat') +
        ' · ' +
        r.player +
        ':' +
        r.architect,
    );
    add(
      sheet,
      'div',
      'line',
      s.local ? t(s.early ? 'earlyNote' : 'localNote', { n: s.index + 1 }) : translated(s, 'line'),
    );
    for (const row of s.history) {
      const entry = add(sheet, 'div', 'record');
      add(
        entry,
        'strong',
        '',
        row.room + ' · ' + (row.room === 1 ? strings.promise : row.promise) + ' · ' + verdicts[row.verdict],
      );
      if (row.noAnswer) add(entry, 'div', 'line', t('noAnswer'));
      add(entry, 'div', 'label', guesses[row.bet] + ' · ' + t(row.correct ? 'opened' : 'lost'));
    }
    add(sheet, 'div', '', t('stats', { d: r.degrees, h: r.hits, p: r.penalty }));
    if (receipt) add(sheet, 'div', 'receipt', receipt);
    button(
      sheet,
      t('again'),
      () => {
        receipt = '';
        game.dispatch('again', {});
      },
      'primary',
    );
  }
  function showProgressLock() {
    const lock = game.locked;
    if (lock !== 'newer_progress' && lock !== 'progress_unverified') return false;
    if (mode !== 'reload') {
      leave();
      modal('reload');
      const key = lock === 'newer_progress' ? 'newerProgress' : 'progressUnverified';
      add(sheet, 'div', 'alert', t(key)).setAttribute('role', 'alert');
    }
    return true;
  }
  function enter() {
    if (!initialized || showProgressLock() || missing) return;
    active = true;
    last = performance.now();
    if (gate.running) {
      modal('pending');
      add(sheet, 'div', 'line', t('running'));
      return;
    }
    modal('');
    draw();
  }
  function leave() {
    active = false;
    gate.close();
    clearTimeout(timer);
  }
  function navigation() {
    if (showProgressLock()) return;
    route++;
    draft = failure = receipt = '';
    leave();
    // The shared barrier owns the restore prompt. Hide the previous room
    // until restore or the player's explicit startNew emits state:change.
    missing = true;
    modal('');
    world.inert = true;
    world.style.visibility = 'hidden';
  }
  // Only the core can distinguish a newer paid position from an unverifiable one.
  game.on('turn:needs-attention', showProgressLock);
  sdk.on('stage:close', () => {
    save();
    leave();
  });
  sdk.on('back', navigation);
  sdk.on('conversation:switch', navigation);
  game.on('state:change', (e) => {
    if (e.reason === 'restore') {
      missing = false;
      gate.close();
      draft = failure = receipt = '';
      if (initialized && !gate.running && game.turn.pending()) {
        active = sdk.stage.visible();
        modal('pending');
        void gate.restore();
        return;
      }
      if (initialized && sdk.stage.visible()) enter();
      return;
    }
    if (e.events.some((x) => x.type === 'entered')) {
      last = performance.now();
      draft = '';
    }
    if (!active) return;
    clearTimeout(timer);
    if (!gate.running) {
      if (!e.events.some((x) => x.type === 'tilted')) draw();
      if (e.events.some((x) => x.type === 'entered' || x.type === 'completed')) save();
    }
  });
  const visibility = () => {
    if (document.hidden) save();
  };
  document.addEventListener('visibilitychange', visibility);
  return {
    host,
    leave,
    move,
    enter,
    draw,
    ready(pending, restoreOffered) {
      initialized = true;
      if (restoreOffered) return navigation();
      if (pending) finish(pending);
      if (sdk.stage.visible()) enter();
    },
    dispose() {
      leave();
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
