import { portrait } from './art.mjs';
import { ROUNDS, begin, daily, randomCase, choices, grade, gameFor, plainLine } from './game.mjs';
import { sceneFor, POOL_SIZE } from './scene.mjs';
import { cashier, recoverQuestion, recoveryAction, reason as issue } from './payment.mjs';
import css from './style.mjs';

import { language, format, forLocale, translate } from './cases.mjs';
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const div = (cls, text) => el('div', cls, text);
const button = (text, fn, cls = '') => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
};
const row = (...items) => {
  const d = div('row');
  d.append(...items);
  return d;
};

export async function play(sdk, manifest) {
  const lang = language(sdk.user?.get()?.locale);
  const { ui: t, items, cases } = forLocale(lang);
  const sentences = (...parts) => parts.filter(Boolean).join(lang === 'en' || lang === 'ko' ? ' ' : '');
  const labels = { miss: t.labelMiss, graze: t.labelGraze, direct: t.labelDirect };
  const hints = { miss: t.hintMiss, graze: t.hintGraze, direct: t.hintDirect };
  const title = (s) =>
    s.early
      ? t.finishTitle
      : s.won
        ? t.titleWin[Math.min(2, s.rounds.filter((r) => r.hitLevel === 'direct').length)]
        : t.titleLose[s.unlocked];
  const local = (s, name) => translate(lang, s.id, name);
  const reason = (failure) =>
    issue(failure.code ?? failure.error, lang, failure.retryAfter ?? failure.data?.retryAfter, failure.status);
  sdk.stage.open('full');
  const root = div('salvage'),
    sheet = div('sheet'),
    style = el('style', '', css);
  root.tabIndex = -1;
  root.lang = lang;
  const mast = div('mast'),
    talk = div('talk'),
    sea = div('sea'),
    host = div('floor');
  const clock = div('clock'),
    turn = div('turn'),
    panel = div('stack'),
    note = div('note');
  note.setAttribute('role', 'status');
  note.hidden = true;
  const say = (text) => {
    note.hidden = !text;
    note.textContent = text;
  };
  const loading = div('loading', t.diving);
  sea.hidden = true;
  sea.append(host, clock, turn, loading);
  const saving = div('note saving', t.notSaved);
  saving.setAttribute('role', 'status');
  saving.hidden = true;
  sheet.append(mast, saving, talk, sea, panel, note);
  root.append(style, sheet);
  // With the restore strip up, the mast is pinned to the top and the strip sits right
  // under it: follow the mast's real height (a two-line English title, the back
  // button's 44px hit area) so the strip never covers it.
  new ResizeObserver(() => root.style.setProperty('--salvage-mast-h', mast.offsetHeight + 'px')).observe(mast);
  sdk.stage.el().replaceChildren(root);
  say(t.diving);
  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }] = await Promise.all(['core', 'barrier'].map(load));
  const seed = () => 'daily:' + daily(Date.now());
  const game = core.createGame(gameFor(lang), sdk, { assetManifest: manifest, seed: seed() });
  const cash = cashier(game.turn, () => game.save.checkpoint());
  let busy = true,
    navigating = false,
    obsolete = 0,
    timer,
    formVersion = 0;
  let action,
    finish,
    caseLabel,
    draft = '',
    selected = '',
    receipt = '',
    unresolved = null;
  const recovery = () => recoveryAction(unresolved, game.locked);
  const available = () => game.capabilities.contexts && game.capabilities.saves;
  function resetForm() {
    clearTimeout(timer);
    formVersion++;
    cash.invalidate();
  }
  let closeButton = null;
  const lead = () => (closeButton ? [closeButton] : []);
  function draw(s) {
    resetForm();
    panel.replaceChildren();
    talk.replaceChildren();
    const blocked = recovery();
    if (navigating || blocked === 'reload' || blocked === 'unverified') {
      mast.replaceChildren(...lead());
      saving.hidden = sea.hidden = talk.hidden = true;
      sheet.className = 'sheet';
      say(blocked === 'reload' ? t.newerProgress : blocked === 'unverified' ? t.progressUnverified : '');
      return;
    }
    say(receipt);
    const c = cases[s.id],
      last = s.rounds.at(-1),
      level = grade(s);
    caseLabel =
      (s.mode === 'daily' ? (s.id === daily(Date.now()) ? t.caseDaily : t.casePast) : t.caseRandom) +
      '  #' +
      String(s.id + 1).padStart(2, '0');
    mast.replaceChildren(...lead(), div('brand', t.brand), div('', caseLabel));
    const fishing = s.phase === 'pool' && available() && !blocked;
    if (fishing && sea.hidden) loading.hidden = false;
    sea.hidden = !fishing;
    sheet.className = 'sheet' + (fishing ? ' fishing' : '');
    talk.hidden = !available() || !!blocked;
    if (!available()) {
      panel.append(div('title', t.cantPlayTitle), div('note', t.cantPlayNote));
      return;
    }
    if (blocked) {
      const check = button(
        t.checkingBtn,
        () => {
          if (busy) return;
          check.disabled = true;
          return recover({ manual: true });
        },
        'main',
      );
      panel.append(div('title', t.checkingTitle), check);
      return;
    }
    const face = div('face');
    face.innerHTML = portrait(s.phase === 'report' && s.won ? 'direct' : level);
    const bubble = div('bubble');
    bubble.append(
      el(
        'span',
        'who',
        level === 'direct' ? t.speakerDirect : level === 'graze' ? t.speakerGraze : t.speakerMiss,
      ),
      document.createTextNode(last ? plainLine(last.line) || c.boast : c.boast),
    );
    talk.append(face, bubble);
    if (fishing) {
      clock.textContent = format(t.seconds, { n: 20 });
      turn.textContent = format(t.roundOf, { n: s.rounds.length + 1 });
      const bag = div(
        'bag',
        s.bag.length
          ? format(t.bagItems, { items: s.bag.map((x) => local(s, x)).join(t.itemJoiner) })
          : level
            ? hints[level]
            : t.bagIdle,
      );
      action = button(t.fire, () => ui.fire?.(), 'main');
      finish = button(t.finish, () => game.dispatch('finish', { ms: s.ready }));
      action.disabled = finish.disabled = !loading.hidden;
      finish.hidden = !s.bag.length;
      panel.append(bag, row(action, finish), div('note', s.bag.length ? t.noteMore : t.noteFirst));
    } else if (s.phase === 'ask') question(s, c);
    else if (s.phase === 'reply') {
      panel.append(
        div('kicker', format(t.askKicker, { n: s.rounds.length, label: labels[level] })),
        div(
          'title',
          s.rounds.length === ROUNDS ? t.doneTitle : format(t.mentioned, { name: local(s, last.name) }),
        ),
        div('note', s.rounds.length === ROUNDS ? t.doneNote : hints[level]),
        button(
          s.rounds.length === ROUNDS ? t.fillForm : t.diveAgain,
          () => {
            draft = '';
            selected = '';
            receipt = '';
            game.dispatch('next', {});
          },
          'main',
        ),
      );
    } else if (s.phase === 'solve') {
      const form = div('panel'),
        pick = {};
      const submit = button(t.reveal, () => game.dispatch('solve', pick), 'main');
      submit.disabled = true;
      form.append(div('title', t.formTitle), div('note', format(t.formNote, { n: s.unlocked })));
      for (const [i, options] of choices(s).entries()) {
        const key = i ? 'act' : 'place',
          group = div('stack');
        form.append(div('kicker', i ? t.whatQ : t.whereQ), group);
        for (const value of options) {
          const b = button(local(s, value), () => {
            pick[key] = value;
            for (const other of group.children) other.setAttribute('aria-pressed', String(other === b));
            submit.disabled = !pick.place || !pick.act;
          });
          b.setAttribute('aria-pressed', 'false');
          group.append(b);
        }
      }
      form.append(submit);
      panel.append(form);
    } else if (s.phase === 'report') report(s, c);
    if (fishing || (s.phase === 'reply' && s.rounds.length < ROUNDS)) panel.append(freeExit());
    root.scrollTop = 0;
    // The pool can be visible before ResizeObserver updates the pointer bounds.
    if (fishing) adapter.resize();
    for (const b of panel.querySelectorAll('button')) if (busy) b.disabled = true;
  }
  function freeExit() {
    return button(t.finishButton, () => {
      if (busy || recovery() || game.turn.pending()) return;
      resetForm();
      draft = selected = receipt = '';
      game.dispatch('closeCase', {});
    });
  }
  function question(s, c) {
    const form = div('panel'),
      evidence = div('row'),
      input = el('textarea', ''),
      price = div('note');
    const free = div('stack');
    free.append(div('note', t.finishNote), freeExit());
    const buy = button(t.buyIdle, confirm, 'main'),
      refresh = button(t.refresh, request);
    price.setAttribute('role', 'status');
    let quote;
    if (!s.bag.includes(selected)) selected = s.bag[0];
    input.setAttribute('aria-label', t.inputAria);
    input.rows = 2;
    input.value = draft;
    input.placeholder = t.placeholder;
    const count = div('note');
    function edit(initial = false) {
      resetForm();
      quote = null;
      buy.disabled = true;
      refresh.hidden = true;
      draft = input.value;
      const size = [...draft.trim()].length;
      count.textContent = format(t.count, { n: size });
      price.textContent = t.priceWait;
      buy.textContent = !size ? t.buyEmpty : size > 50 ? t.buyLong : t.pricing;
      if (size && size <= 50 && !busy) {
        if (initial === true && receipt) {
          refresh.hidden = false;
          buy.textContent = t.noQuote;
          price.textContent = '';
        } else timer = setTimeout(request, 750);
      }
    }
    async function request() {
      resetForm();
      const current = formVersion;
      buy.disabled = true;
      refresh.hidden = true;
      buy.textContent = t.pricing;
      try {
        const q = await cash.price({ question: draft.trim(), evidence: selected });
        if (!q || current !== formVersion) return;
        quote = q;
        buy.disabled = false;
        if (q.unquoted || q.maxCharge == null) {
          buy.textContent = t.buyOk.split(' · ')[0];
          price.textContent = '';
        } else {
          buy.textContent = format(q.expectedCharge == null ? t.buyMax : t.buyOk, {
            n: q.expectedCharge ?? q.maxCharge,
          });
          price.textContent = format(t.priceNote, { n: q.maxCharge });
        }
      } catch (error) {
        if (current !== formVersion) return;
        buy.textContent = t.noQuote;
        refresh.hidden = false;
        price.textContent = reason(error) ?? t.quoteFail;
      }
    }
    async function confirm() {
      if (busy || !quote || buy.disabled) return;
      if (!quote.unquoted && quote.expiresAt && Date.parse(quote.expiresAt) <= Date.now()) return request();
      busy = true;
      for (const n of form.querySelectorAll('button,textarea')) n.disabled = true;
      buy.textContent = t.thinking;
      await settle(() => cash.buy(quote));
    }
    for (const name of s.bag) {
      if (s.bag.length === 1) {
        evidence.append(el('span', 'evidence', local(s, name)));
        continue;
      }
      const b = button(local(s, name), () => {
        selected = name;
        for (const other of evidence.children) other.setAttribute('aria-pressed', String(b === other));
        edit();
      });
      b.setAttribute('aria-pressed', String(name === selected));
      evidence.append(b);
    }
    input.oninput = edit;
    input.disabled = busy;
    form.append(
      div('kicker', format(t.slam, { n: s.rounds.length + 1 })),
      evidence,
      ...(s.rounds.length ? [div('note', format(t.original, { boast: c.boast }))] : []),
      input,
      count,
      ...(s.rounds.length === ROUNDS - 1 ? [div('kicker', t.lastNote)] : []),
      div('note', t.retryHint),
      price,
      buy,
      refresh,
      free,
    );
    panel.append(form);
    if (receipt) {
      form.prepend(div('kicker', receipt));
      say('');
    }
    edit(true);
  }
  function report(s, c) {
    const card = div('verdict'),
      marks = div('marks');
    for (const [i, r] of s.rounds.entries()) {
      const item = div('');
      item.append(el('b', '', format(t.markRound, { n: i + 1 })), labels[r.hitLevel]);
      marks.append(item);
    }
    if (s.early) {
      const found = [...new Set([...s.rounds.flatMap((r) => r.bag), ...s.bag])];
      card.append(
        div('title', title(s)),
        div('', s.rounds.length ? format(t.finishAsked, { n: s.rounds.length, max: ROUNDS }) : t.finishNone),
      );
      if (s.rounds.length) card.append(marks);
      if (found.length)
        card.append(div('', format(t.bagItems, { items: found.map((x) => local(s, x)).join(t.itemJoiner) })));
    } else {
      card.append(
        row(div('title', title(s)), div('stamp', s.won ? t.won : t.lost)),
        marks,
        div('', format(t.yourPick, { place: local(s, s.pick.place), act: local(s, s.pick.act) })),
      );
    }
    card.append(div('truth', c.place + ' · ' + c.act), div('', c.truth));
    const copy = button(t.copy, async () => {
      let link = '';
      try {
        link = sdk.share.link();
      } catch {}
      const text = [
        format(t.reportTitle, { label: caseLabel }),
        title(s),
        s.rounds.map((r) => labels[r.hitLevel]).join(' → '),
        t.reportCta,
        link,
      ]
        .join('\n')
        .trim();
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = t.copied;
      } catch {
        const area = el('textarea', '');
        area.value = text;
        area.readOnly = true;
        area.setAttribute('aria-label', t.copyAria);
        copy.replaceWith(area);
        area.select();
      }
    });
    panel.append(
      card,
      row(
        copy,
        button(t.again, () => fresh('random:' + randomCase(s.id, Math.random())), 'main'),
      ),
      div('note', t.reportNote),
    );
    if (s.id !== daily(Date.now())) panel.append(button(t.daily, () => fresh(seed())));
  }
  async function fresh(key) {
    if (busy || recovery()) return;
    receipt = draft = selected = '';
    const token = obsolete;
    // startNew redraws immediately. The core may still be waiting for its
    // save quota, so keep play available and signal when it is safe to leave.
    saving.hidden = false;
    const saved = await begin(game, key).catch(() => false);
    if (token === obsolete && saved) saving.hidden = true;
  }
  async function settle(run) {
    const token = obsolete;
    // A refused batch open emits a stopped row, then throws the original SDK error.
    let stopped;
    const off = game.on('turn:step', (row) => {
      if (row.status === 'stopped' && row.step === 'question') stopped = row;
    });
    try {
      const result = await run();
      if (token !== obsolete) return;
      const r = result?.rows?.at(-1);
      if (r) {
        unresolved = r.status === 'unknown' ? r : null;
        const blocked = recovery();
        if (blocked === 'reload' || blocked === 'unverified') return;
        if (r.status === 'applied') saving.hidden = true;
        const charge =
          result.rows.every((row) => row.settled === true) && Number.isFinite(result.charged)
            ? format(t.charged, { n: result.charged })
            : t.checkCharge;
        const hint = reason(r);
        if (blocked === 'check') {
          receipt = hint ? sentences(hint, charge) : t.checkThen;
          return;
        }
        const noAnswer = r.status === 'fallback' || result.rows.some((row) => row.status === 'failed');
        const message =
          r.status === 'applied'
            ? ''
            : noAnswer
              ? sentences(t.noValid, r.status === 'stopped' && hint)
              : (hint ?? t.notDone);
        receipt = sentences(message, charge);
      }
    } catch (error) {
      if (token !== obsolete) return;
      unresolved = { status: 'unknown' };
      receipt = t.checkThen;
      const refusal = reason(stopped && stopped.error === error.code ? stopped : error);
      if (refusal && !game.turn.pending()) {
        unresolved = null;
        receipt = refusal;
      }
    } finally {
      off();
      if (token === obsolete) {
        busy = false;
        draw(game.state);
      }
    }
  }
  async function recover(options) {
    busy = true;
    unresolved = null;
    await settle(() => recoverQuestion(game, options));
  }
  const ui = {
    draw,
    label: (id, o) => items[o.kind] ?? translate(lang, id, o.name),
    waiting: () => !sea.hidden && !loading.hidden,
    painted(canvas) {
      if (sea.hidden || !host.contains(canvas) || !canvas.clientWidth || !canvas.clientHeight) return;
      loading.hidden = true;
    },
    enabled: () => loading.hidden && !sea.hidden && !busy && !navigating && !recovery() && available(),
    tick(seconds, shot) {
      if (!action) return;
      clock.textContent = format(t.seconds, { n: seconds });
      action.disabled = !ui.enabled() || !!shot;
      finish.disabled = action.disabled;
      action.textContent = !shot
        ? t.fire
        : shot.kind === 'cup'
          ? t.shotCup
          : shot.kind === 'shield'
            ? t.shotShield
            : t.reeling;
    },
  };
  const scene = sceneFor(ui);
  let adapter;
  const mount = async () => {
    loading.hidden = false;
    if (action) action.disabled = finish.disabled = true;
    await adapter.mount(host, game);
    // Scene creation can draw the pool before mount finishes wiring resize.
    if (!sea.hidden) adapter.resize();
  };
  // The seed initializes the whole pool with no player command or checkpoint.
  const startToday = () => game.save.startNew(seed());
  const barrier = createBarrier({
    sdk,
    game,
    root,
    mount,
    unmount: () => adapter?.unmount(),
    needs: ['contexts'],
    onNewGame: startToday,
    onStripChange: () => {
      if (!sea.hidden) adapter?.resize();
    },
  });
  // Full stage hides the platform's back button: this is the way back to the chat.
  // draw() rebuilds the mast, so it puts this same button back each time.
  closeButton = barrier.closeButton({ className: 'back', onClose: resetForm });
  mast.prepend(closeButton);
  sdk.on('dispose', () => barrier.dispose());
  await barrier.whenPlayable();
  const [{ default: Phaser }, { createPhaserAdapter }] = await Promise.all(
    ['engine/phaser', 'engine/adapter'].map(load),
  );
  adapter = createPhaserAdapter({
    Phaser,
    sdk,
    scene,
    // RESIZE caches the zero bounds of a hidden pool. Keep the drawing buffer
    // at texture resolution across questions and let CSS fit the visible frame.
    config: {
      audio: { noAudio: true },
      backgroundColor: '#103348',
      scale: { min: POOL_SIZE, max: POOL_SIZE },
    },
  });
  game.on('turn:needs-attention', () => {
    // Manual history restoration and checkpoint writes can lock the game
    // outside the paid question handler, without emitting a state change.
    if (game.locked) draw(game.state);
  });
  game.on('state:change', (e) => {
    if (!adapter.phaser) scene.invalidate();
    if (e.reason === 'restore') {
      scene.invalidate();
      resetForm();
      if (navigating) {
        navigating = false;
        const token = obsolete;
        queueMicrotask(() => {
          if (token === obsolete && !barrier.blocked) void recover();
        });
      }
    }
    if (e.events?.some((x) => x.type === 'report')) void game.save.checkpoint().catch(() => {});
  });
  function switched() {
    scene.invalidate();
    obsolete++;
    navigating = true;
    saving.hidden = true;
    busy = false;
    unresolved = null;
    draft = selected = receipt = '';
    resetForm();
    draw(game.state);
  }
  sdk.on('conversation:switch', switched);
  sdk.on('back', switched);
  sdk.on('stage:close', resetForm);
  sdk.on('dispose', () => {
    obsolete++;
    resetForm();
  });
  const initialRoute = obsolete;
  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (initialRoute === obsolete && !restored && !game.locked) {
    if (barrier.restoreOffered) navigating = true;
    else if (!startToday()) {
      // Keep the placeholder scene hidden until a restore or a new game succeeds.
      navigating = true;
      barrier.offerRestore();
    }
  }
  await mount();
  barrier.mounted();
  await recover();
}
