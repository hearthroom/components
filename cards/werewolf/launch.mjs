import { guild, rules, actors, room, evidence, moving, alive } from './game.mjs';
import { guildScene, colors } from './scene.mjs';
import { planHearing, hearingSession, recoveryAction } from './hearing.mjs';
import { style } from './style.mjs';

// prettier-ignore
const MANIFEST = /*hr:manifest*/{version:1,assets:{}}; /*/hr:manifest*/
// prettier-ignore
const ENGINE = /*hr:engine*/'phaser'; /*/hr:engine*/
import { format, language, dictionary } from './i18n.mjs';
const sdk = window.sdk;
const locale = language(sdk?.user?.get?.()?.locale);
const { ui, scene, names, props, rooms } = dictionary(locale);
const tr = (key, values) => format(ui[key], values);
function refusalText(reason, checking = false) {
  const code = reason?.code ?? reason?.error;
  if (code === 'INSUFFICIENT' && !checking) return ui.refused;
  const key = code === 'PAUSED' ? 'paused' : code === 'RATE_LIMITED' ? 'rateLimited' : null;
  if (!key) return '';
  const label = checking ? key + 'Check' : key;
  return reason.retryAfter ? tr(label + 'Wait', { sec: reason.retryAfter }) : ui[label];
}
const dropVars = (d) => ({
  room: rooms[room(d.at)],
  name: names[d.who],
  prop: props[d.who],
  n: rules.seenPenalty,
});
const terms = {
  'zh-Hant': /(\d+(?:\.\d+)? ?(?:積分|次|秒)|預估|積分|判勝負|另計|信物)/u,
  'zh-Hans': /(\d+(?:\.\d+)? ?(?:积分|次|秒)|预估|积分|判胜负|另计|信物)/u,
  en: /(\d+ credits?(?: charged)?)/u,
  ja: /(によって|\d+ポイント|プレイ)/u,
};
function node(tag, cls = '', value) {
  const el = document.createElement(tag);
  el.className = cls;
  if (tag === 'h1' || tag === 'h2') el.lang = locale;
  if (value != null) {
    if (terms[locale] && (tag === 'p' || cls === 'notice')) {
      const parts = String(value).split(terms[locale]);
      parts.forEach((part, i) => el.append(i % 2 ? node('span', 'term', part) : part));
    } else el.textContent = value;
  }
  return el;
}
function group(cls, ...children) {
  const el = node('div', cls);
  el.append(...children);
  return el;
}
function button(label, act, cls = '') {
  const b = node('button', cls, label);
  b.type = 'button';
  b.onclick = act;
  return b;
}
const strong = (label, act) => button(label, act, 'strong');
const hint = (line) => node('p', 'hint', line);
// Only the card's formatted observation uses this layout. Never parse model speech.
function observation(line) {
  if (locale !== 'en') return hint(line);
  const fields = line.split(/ [|·] /u);
  if (fields.length !== 5) return hint(line);
  const what = fields.pop();
  const note = node('p', 'hint observation');
  const meta = node('span', 'fields');
  for (const value of fields) meta.append(node('span', 'term', value), ' ');
  note.append(meta, what);
  return note;
}
const title = (line) => node('h2', '', line);
const label = (line) => node('div', 'eyebrow', line);
const asset = (k) => new URL(MANIFEST.assets[k].url, location.href).href;

// All testimony, player text and receipts are rendered as text.
async function start(root) {
  if (ENGINE !== 'phaser') throw new Error('This card requires Phaser');
  const host = node('div', 'host'),
    side = node('div', 'side'),
    clock = node('div'),
    log = node('div', 'log');
  const updateLog = () => {
    log.classList.toggle('more-below', log.scrollHeight - log.clientHeight - log.scrollTop > 1);
  };
  const spread = group('spread', group('board', host), log, side);
  const heading = group(
    'row',
    node('div', 'mark', '☾'),
    group('', node('h1', '', ui.title), node('p', 'sub', ui.sub)),
  );
  root.append(node('style', '', style), group('folio', group('head', heading, clock), spread));
  side.append(hint(ui.loading));

  const { createGame } = await import(asset('core'));
  const { createBarrier } = await import(asset('barrier'));
  const { game, execute } = hearingSession(createGame, guild, sdk, { assetManifest: MANIFEST });
  let adapter;
  let recovery = null;
  let navigating = false;
  let missing = false;
  const reloadRequired = () => recovery === 'reload' || recovery === 'unverified';
  const mount = async () => adapter.mount(host, game);
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount,
    unmount: () => adapter?.unmount(),
    onNewGame: restart,
    onStripChange: () => adapter?.resize(),
    canRestore: () => !reloadRequired(),
    needs: ['contexts'],
  });
  // Full stage hides the platform's back button: this is the way back to the chat.
  heading.prepend(barrier.closeButton({ className: 'back' }));
  const restored = await game.save.restore();
  await barrier.whenPlayable();
  // The initial state is the intro. Only the player's Enter action starts the clock.
  if (!restored) {
    if (barrier.restoreOffered) missing = true;
    else if (!game.save.startNew()) {
      missing = true;
      barrier.offerRestore();
    }
  }
  log.addEventListener('scroll', updateLog, { passive: true });
  const logResize = new ResizeObserver(updateLog);
  logResize.observe(log);
  let busy = '',
    notice = '',
    quote = null,
    target = '',
    lie = '',
    generation = 0;
  let provisionalRows = 0;
  let receipts = [],
    ready = false,
    lastPhase = '',
    lastDrop = -1;
  const Phaser = (await import(asset('engine/phaser'))).default;
  const { createPhaserAdapter } = await import(asset('engine/adapter'));
  const active = () =>
    ready && !busy && !recovery && !missing && !barrier.blocked && sdk.stage.visible() && !document.hidden;
  adapter = createPhaserAdapter({
    Phaser,
    sdk,
    scene: guildScene(active, scene),
    config: { type: Phaser.CANVAS, audio: { noAudio: true }, backgroundColor: '#100f1c' },
  });

  function clearPage() {
    generation++;
    navigating = false;
    busy = '';
    notice = '';
    quote = null;
    target = '';
    lie = '';
    provisionalRows = 0;
    receipts = [];
    recovery = null;
    missing = false;
    lastPhase = '';
    lastDrop = -1;
  }
  function restart() {
    if (busy || recovery) return false;
    clearPage();
    const started = game.save.startNew();
    missing = !started;
    draw();
    root.scrollTop = 0;
    return started;
  }
  function playAgain() {
    if (!restart()) barrier.offerRestore();
  }
  function changeChat() {
    if (reloadRequired()) return draw();
    clearPage();
    // A locked instance never sends a restore or save:missing event.
    recovery = recoveryAction([], game.locked);
    if (reloadRequired()) return draw();
    navigating = true;
    busy = ui.busyCheckSave;
    side.replaceChildren(hint(busy));
    log.replaceChildren();
    clock.replaceChildren();
  }
  for (const event of ['conversation:switch', 'back']) sdk.on(event, changeChat);
  sdk.on('dispose', () => {
    ready = false;
    generation++;
    logResize.disconnect();
    barrier.dispose();
  });
  game.on('save:missing', () => {
    if (!navigating) return;
    navigating = false;
    missing = true;
    busy = '';
    draw();
  });
  // A checkpoint or history restore can lock the page outside a hearing.
  game.on('turn:needs-attention', () => {
    if (game.locked) draw();
  });
  game.on('state:change', (event) => {
    if (event.reason === 'restore' && (navigating || missing)) {
      navigating = false;
      busy = '';
      missing = false;
      void reconcile();
      return;
    }
    if (!busy) draw();
  });
  function report(result) {
    if (result?.refused) {
      notice = result.refused === 'EXPIRED' ? ui.expired : ui.refused;
      return;
    }
    const row = result?.rows?.at(-1);
    if (!row) return;
    if (provisionalRows) receipts.splice(-provisionalRows);
    const skipped = row.status === 'fallback' && row.error === 'budget_exceeded';
    const retried = result.rows.length > 1 && !skipped;
    recovery = recoveryAction(result.rows, game.locked);
    if (reloadRequired()) return;
    for (const attempt of result.rows) {
      const confirmed = attempt.settled === true && Number.isFinite(attempt.charged);
      const status =
        {
          applied: ui.statusApplied,
          fallback: skipped ? ui.statusSkipped : retried ? ui.statusFallback : ui.statusFailed,
          stopped: ui.statusStopped,
          failed: ui.statusFailed,
        }[attempt.status] || ui.statusPending;
      receipts.push(
        tr(confirmed ? 'receiptCharged' : 'receiptCheck', {
          who: names[attempt.step] || names.table,
          status,
          n: attempt.charged,
        }),
      );
    }
    provisionalRows = recovery ? result.rows.length : 0;
    if (recovery) notice = [ui.receiptUncertain, refusalText(row, true)].filter(Boolean).join(' ');
    else if (['failed', 'stopped'].includes(row.status)) notice = refusalText(row) || ui.stepFailed;
    else if (row.status === 'fallback') {
      notice = skipped ? ui.repairSkipped : retried ? ui.fallbackNotice : ui.stepFailed;
      if (row.step !== 'table' && alive(game.state).includes(row.step)) {
        target = row.step;
        notice += '\n' + evidence(game.state, target, game.state.book[target].length - 1, locale);
      }
    } else {
      lie = '';
      target = '';
      notice = '';
    }
  }
  async function reconcile(options) {
    const token = generation;
    busy = options?.manual ? ui.busyReconcile : ui.busyCheckSave;
    if (options?.manual) draw();
    try {
      const result = await execute(undefined, options);
      if (token !== generation || reloadRequired()) return;
      recovery = null;
      notice = '';
      report(result);
    } catch {
      if (token === generation) {
        recovery = 'check';
        notice = ui.reconcilePending;
      }
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  async function ask(id) {
    if (busy || quote || recovery) return;
    const token = generation;
    busy = ui.busyQuote;
    notice = '';
    draw();
    try {
      const plan = await planHearing(game, id, lie.trim(), locale);
      if (token !== generation) return;
      const failed = plan.steps.find((item) => !item.ok);
      const hardRefusal = failed?.code && ['PAUSED', 'RATE_LIMITED', 'INSUFFICIENT', 'MODEL_UNSUPPORTED', 'CHARGE_LIMIT', 'capability_missing'].includes(failed.code);
      if (hardRefusal) notice = refusalText(failed) || ui.quoteFail;
      else if (plan.steps.every((item) => item.ok) && Number.isSafeInteger(plan.maxCharge) && plan.maxCharge > 0)
        quote = plan;
      else quote = { plan, maxCharge: null, expectedCharge: null, unquoted: true };
    } catch {
      if (token === generation) notice = ui.quoteSaveFail;
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  async function confirm() {
    if (busy || !quote || recovery) return;
    const agreed = quote,
      token = generation;
    quote = null;
    busy = ui.busyRecord;
    draw();
    try {
      const result = await execute(agreed);
      if (token === generation) report(result);
    } catch {
      if (token === generation) {
        recovery = 'check';
        notice = ui.resultUnknown;
      }
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  function choices(s, plant) {
    const box = group('choices');
    for (const id of alive(s)) {
      const b = button('', () => {
        if (plant) game.dispatch('plant', { who: id });
        else {
          target = id;
          draw();
        }
      });
      const name = node('div', '', names[id]);
      name.style.color = colors[id];
      b.append(name);
      if (plant) b.append(node('div', '', props[id]));
      else b.setAttribute('aria-pressed', String(id === target));
      box.append(b);
    }
    return box;
  }
  function testimony(s) {
    log.replaceChildren();
    const left = s.end === 'left';
    const records = s.minutes.filter((m) => left || m.round === s.round);
    for (const m of records) {
      for (const { who, line, pick } of m.lines) {
        const tag = label(tr(m.lines.length > 1 ? 'tagTable' : 'tagCall', { name: names[who] }));
        tag.style.color = colors[who];
        log.append(group('entry', tag, node('p', '', line), observation(evidence(s, who, pick, locale))));
      }
      const changes = Object.entries(m.changes)
        .filter(([, n]) => n)
        .map(([k, n]) => names[k] + (n > 0 ? ' +' : ' ') + n);
      log.append(hint(changes.join('　') || ui.noChange));
    }
    if (left || !records.length) {
      for (let round = left ? 1 : s.round; round <= s.round; round++) {
        log.append(label(tr('notesHeader', { round })));
        if (left) {
          for (const d of s.drops.filter((d) => d.round === round))
            log.append(hint(tr(d.seen.length ? 'plantedSeen' : 'plantedHidden', dropVars(d))));
        }
        for (const who of actors) {
          const notes = s.book[who].flatMap((e, i) =>
            e.round === round ? [observation(evidence(s, who, i, locale))] : [],
          );
          if (notes.length) log.append(group('entry stack', ...notes));
        }
      }
    }
    log.scrollTop = !left && records.length > 1 ? log.scrollHeight : 0;
    updateLog();
  }
  function scores(s) {
    const meter = group('scores');
    for (const id of ['you', ...actors]) {
      const name = names[id];
      const n = s.scores[id],
        gone = s.out.includes(id);
      const cell = group(
        'person',
        node('b', '', gone ? ui.scoreOut : n),
        node('div', 'track'),
        node('span', '', name),
      );
      cell.style.setProperty('--id', gone ? '#b2a5b0' : colors[id]);
      cell.style.setProperty('--score', (gone ? 0 : n * 10) + '%');
      meter.append(cell);
    }
    return group('panel stack scoreboard', label(ui.scoreHeader), meter);
  }
  async function leave() {
    if (busy || recovery || missing) return;
    const token = generation;
    busy = ui.leaveSaving;
    quote = null;
    notice = '';
    lie = '';
    draw();
    try {
      if (game.dispatch('leave', {}).ok) await game.save.checkpoint();
    } finally {
      if (token === generation) {
        busy = '';
        draw();
      }
    }
  }
  function talk(s, body) {
    const table = s.phase === 'table';
    if (!table && !alive(s).includes(target)) target = alive(s)[0];
    if (quote) {
      if (!table) body.append(hint(tr('lieTo', { name: names[target], lie })));
      const key = table
        ? quote.expectedCharge == null
          ? 'confirmTableMax'
          : 'confirmTableExpected'
        : quote.expectedCharge == null
          ? 'confirmCallMax'
          : 'confirmCallExpected';
      if (quote.unquoted || quote.maxCharge == null) {
        const plain = tr(table ? 'confirmTableExpected' : 'confirmCallExpected', { name: names[target], n: 0 }).split(' · ')[0];
        body.append(
          strong(plain, confirm),
          button(ui.cancel, () => {
            quote = null;
            draw();
          }),
        );
      } else {
        body.append(
          hint(tr('maxCharge', { max: quote.maxCharge })),
          strong(tr(key, { name: names[target], n: quote.expectedCharge ?? quote.maxCharge }), confirm),
          button(ui.cancel, () => {
            quote = null;
            draw();
          }),
        );
      }
    } else if (table) {
      body.append(
        hint(ui.tableHint),
        strong(ui.ringBell, () => ask('table')),
      );
    } else {
      const input = node('textarea');
      input.rows = 2;
      input.maxLength = 80;
      input.placeholder = ui.liePlaceholder;
      input.value = lie;
      input.setAttribute('aria-label', ui.lieAria);
      const send = strong(tr('sendCall', { name: names[target] }), () => ask(target));
      send.disabled = !lie.trim();
      input.oninput = () => {
        lie = input.value;
        send.disabled = !lie.trim();
      };
      body.append(choices(s, false), input, send);
    }
  }
  function draw() {
    if (game.locked) recovery = recoveryAction([], game.locked);
    if (barrier.blocked && !reloadRequired()) return;
    spread.classList.toggle('stale', reloadRequired());
    if (reloadRequired()) {
      clock.replaceChildren();
      log.replaceChildren();
      const status = group('panel', hint(recovery === 'unverified' ? ui.progressUnverified : ui.newerProgress));
      status.setAttribute('role', 'status');
      side.replaceChildren(status);
      root.scrollTop = 0;
      return;
    }
    if (busy || recovery) {
      lastPhase = '';
      const box = group('panel stack', label(ui.panelTitle), hint(busy || notice));
      box.setAttribute('role', 'status');
      if (!busy) box.append(strong(ui.reconcile, () => reconcile({ manual: true })));
      side.replaceChildren(box);
      return;
    }
    if (missing) {
      spread.classList.add('meeting');
      log.replaceChildren();
      clock.replaceChildren();
      // The shared barrier owns the restore and new-game actions.
      side.replaceChildren();
      return;
    }
    const s = game.state;
    const running = moving(s),
      meeting = !running && s.phase !== 'intro' && s.end !== 'locked';
    const time = running
      ? tr('hudSeconds', { n: Math.ceil(s.left / 4) })
      : s.calls + ' / ' + rules.callsPerNight * rules.nights;
    clock.replaceChildren(
      node('div', 'timer ' + (s.lit.length && running ? 'danger' : 'gold'), time),
      hint(running ? rooms[room(s.at)] : ui.hudProgress),
    );
    if (
      !busy &&
      running &&
      s.phase === lastPhase &&
      lastDrop === s.drops.length &&
      side.querySelector('.watch')
    ) {
      updateWatch(s);
      return;
    }
    if (lastPhase !== s.phase) root.scrollTop = 0;
    lastPhase = s.phase;
    lastDrop = s.drops.length;
    const revealingBoard = !meeting && spread.classList.contains('meeting');
    spread.classList.toggle('meeting', meeting);
    if (meeting) testimony(s);
    const body = group('panel stack');
    side.replaceChildren(body);
    if (s.phase === 'intro') {
      body.append(
        label(ui.introGuild),
        title(ui.introTitle),
        node('p', '', ui.introBody),
        hint(tr('introHint', { calls: rules.callsPerNight * rules.nights, total: rules.estimated })),
        strong(ui.enter, () => {
          if (game.dispatch('enter', {}).ok) return;
          recovery = recoveryAction([], game.locked) || 'unverified';
          draw();
        }),
      );
    } else if (running) {
      if (s.phase === 'hunt') body.append(label(ui.stealLabel), title(ui.stealTitle), hint(ui.stealHint));
      else {
        body.append(label(tr('darkLabel', { round: s.round })), node('div', 'watch'));
        if (!s.drops.some((d) => d.round === s.round)) body.append(hint(ui.plantHint), choices(s, true));
        else {
          const d = s.drops.at(-1);
          body.append(hint(tr(d.seen.length ? 'plantedSeen' : 'plantedHidden', dropVars(d))));
        }
      }
      if (s.phase === 'hunt') body.append(node('div', 'watch'));
      updateWatch(s);
    } else if (s.phase === 'interval') {
      body.append(
        label(ui.exileLabel),
        title(tr('exileTitle', { name: names[s.out[0]] })),
        hint(tr('exileHint', { sec: rules.secondSeconds })),
        strong(ui.nextNight, () => game.dispatch('next', {})),
      );
    } else if (s.end === 'left') {
      body.append(label(ui.finishHeader), title(ui.finishTitle), hint(tr('finishReport', s)));
      if (s.out.length)
        body.append(hint(tr('endExiled', { names: s.out.map((id) => names[id]).join(ui.listSep) })));
      body.append(strong(ui.again, playAgain));
    } else if (s.phase === 'end') {
      body.append(
        label(ui.endLabel),
        title({ won: ui.endWon, lost: ui.endLost, locked: ui.endLocked }[s.end]),
        hint(
          s.end === 'locked'
            ? ui.endNoChalice
            : tr('endExiled', { names: s.out.map((id) => names[id]).join(ui.listSep) }),
        ),
        strong(ui.again, playAgain),
      );
    } else {
      body.append(
        label(tr('meetingLabel', { round: s.round })),
        title(
          s.phase === 'table'
            ? ui.meetingTable
            : tr('meetingCall', { n: s.calls % rules.callsPerNight, max: rules.callsPerNight - 1 }),
        ),
      );
      const drop = s.drops.find((d) => d.round === s.round);
      if (drop) body.append(hint(tr('lostItem', dropVars(drop))));
      talk(s, body);
      body.append(button(ui.finishEarly, leave));
    }
    if (notice) {
      const [message, record] = notice.split('\n');
      body.append(node('div', 'notice', message));
      if (record) body.append(observation(record));
    }
    if (s.phase !== 'intro' && s.end !== 'locked') side.append(scores(s));
    if (receipts.length) {
      const history = node('details', 'charges legend');
      history.append(
        node('summary', '', tr('receiptsSummary', { n: receipts.length })),
        ...receipts.map(hint),
      );
      side.append(history);
    }
    // The meeting hides the board. Restore its size before the first tap.
    if (revealingBoard) adapter.resize();
  }
  function updateWatch(s) {
    const watch = side.querySelector('.watch');
    const line =
      s.phase === 'hunt'
        ? ui.watchHunt
        : s.lit.length
          ? tr('watchLit', { names: s.lit.map((k) => names[k]).join(ui.listSep) })
          : ui.watchHidden;
    watch.textContent = line;
    watch.classList.toggle('danger', !!s.lit.length);
    if (s.phase === 'dark') side.querySelector('.scoreboard')?.replaceWith(scores(s));
  }
  await reconcile();
  await mount();
  ready = true;
  barrier.mounted();
}
if (sdk?.stage) {
  sdk.stage.open('full');
  const root = node('div', 'guild');
  root.tabIndex = -1;
  root.lang = locale;
  sdk.stage.el().replaceChildren(root);
  start(root).catch(() => root.replaceChildren(hint(ui.loadFail)));
}
