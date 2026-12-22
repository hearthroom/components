// The match page: a pure view (view.mjs) of what the player has read (model.mjs), the player's
// taps, and the loop that lets the AI seats play one page ahead. The rules are in rules.mjs.
// AI seats run through community/game-turn-ux; this page draws its own bar for trouble from that
// component's state (status.mjs), so the bar, the Stop button and the page never disagree.
import { makeWolf, PERSONAS, BOARDS, AI_CONTEXTS, ADVISOR, levelsFor, nightSteps, isWolf, current, autoMove, chooseOptions, aliveIds, advisorVars, boardOf, WOLF_TEAM, LIMITS, matchKey, stepFor, stepInfo } from './rules.mjs';
import { WOLF_UI, wolfLocale } from './copy.mjs';
import { factsOf, beatsOf, suspicion } from './facts.mjs';
import { startPages, unread, settle, forward, back, toLatest, mayRun, livePage, resumePages } from './pages.mjs';
import { createNight, planNight, paceOf } from './night.mjs';
import { modelOf, words, LOOKS } from './model.mjs';
import { statusOf, holds } from './status.mjs';
import { saveName, LOBBY, lowRoom } from './save-name.mjs';
import { oldSaves } from './old-saves.mjs';
import { screenOf, topBar, nextOf, dockOf, zoomOf, barOf, lockOf, panelOf, sideOf, sideTabs, tableOf, waited } from './view.mjs';
import { sentencesOf } from './talk.mjs';
import { blips } from './sound.mjs';
import css from './style.mjs';

const NOTES_KEY = 'wolf6:match', SETUP_KEY = 'wolf6:table', MUTE_KEY = 'wolf6:muted', FULL_KEY = 'wolf6:nofull';
const MAX_SLOTS = 8, TICK_MS = 200;
const MAX_SPEECH = LIMITS.playerSpeech;
const TITLES = { wolfKing: 'titleWolfKing', caught: 'titleCaught', firstNightCheck: 'titleFirstNightCheck', sixthSense: 'titleSixthSense', goodWin: 'titleGoodWin', fooled: 'titleFooled' };
// What the advisor is told a mark means.
const ADVISOR_TAG = { g: 'good', s: 'doubt', w: 'wolf', k: 'god' };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function play(sdk, manifest) {
  const lang = wolfLocale(sdk.user?.get?.()?.locale);
  const w = words(lang), old = WOLF_UI[lang];
  sdk.stage.open('full');

  // ---- the frame. Regions are filled by paint(); the speech box is a node of its own that no
  // repaint touches, so words, caret and keyboard stay while the match moves on around it.
  const root = document.createElement('div');
  root.className = 'hr-card-wolf';
  root.lang = lang;
  root.innerHTML = `<style></style><div id="wf-app"><header id="wf-top"></header><section id="wf-scene" aria-hidden="true"></section><div id="wf-mid"><main id="wf-stage"></main><div id="wf-pen" hidden><textarea id="wf-ta" maxlength="${MAX_SPEECH + 200}"></textarea><span id="wf-cnt"></span></div></div><aside id="wf-side"></aside><aside id="wf-tbl"></aside><div id="wf-status"></div><div id="wf-actions"></div><nav id="wf-dock"></nav><section id="wf-sheet" hidden></section><div id="wf-zoom" hidden></div><div id="wf-lock"></div><div id="wf-toast" role="status" hidden></div></div><div id="wf-say" aria-live="polite"></div>`;
  root.querySelector('style').textContent = css;
  const host = sdk.stage.el();
  host.replaceChildren(root);
  const $ = (id) => root.querySelector('#wf-' + id);
  const box = { top: $('top'), scene: $('scene'), stage: $('stage'), side: $('side'), tbl: $('tbl'), status: $('status'), actions: $('actions'), dock: $('dock'), sheet: $('sheet'), zoom: $('zoom'), lock: $('lock') };
  const app = $('app'), pen = $('pen'), ta = $('ta'), cnt = $('cnt'), toastBox = $('toast');
  box.dock.setAttribute('aria-label', w('dock.aria'));
  box.side.setAttribute('aria-label', w('side.recordsAria'));
  ta.setAttribute('aria-label', w('compose.speechAria'));
  ta.placeholder = w('compose.placeholder');

  const load = (key) => import(new URL(manifest.assets[key].url, location.href).href);
  const [core, { createBarrier }, T, { createTurnUx }, { createRoster }] = await Promise.all(['core', 'barrier', 'multi-context-table', 'game-turn-ux', 'ai-player-roster'].map(load));
  const def = makeWolf(T);
  const seed = () => 'wolf6:' + Date.now();
  const game = core.createGame(def, sdk, { assetManifest: manifest, seed: seed(), slots: { label: nameSave, max: MAX_SLOTS } });

  // ---- what is not game state
  const blank = (runId) => ({ runId, marks: {}, memo: {}, lines: [], draft: '', guesses: [], peek: false, pages: null, night: null, queued: undefined, ran: undefined, showMarks: true });
  let notes = blank(null), p = startPages();
  const ui = { sel: null, open: new Set(), pin: 'seat', sheet: null, guess: [], setup: { players: 9, level: 'standard', prefer: 'random', advisor: true, ...store.get(SETUP_KEY) } };
  if (!BOARDS[ui.setup.players]) ui.setup.players = 9;
  if (!BOARDS[ui.setup.players][ui.setup.level]) ui.setup.level = levelsFor(ui.setup.players).at(-1);
  if (!boardOf(ui.setup.players, ui.setup.level)[ui.setup.prefer]) ui.setup.prefer = 'random';
  let layout = { side: false, desk: false, big: false, strip: true };
  let booted = false, busy = false, gen = 0, dirty = true, roleUp = false, night = null, paused = false, fast = null;
  let watch = { key: '', since: 0 }, idleSince = 0, refusal = null, checking = false, checked = false, switched = 0, resumed = null, reconnect = false;
  let picking = false, modelsBusy = false, advice = null, shownModels = {}, savesBusy = false, savesNote = '', roomAsked = false, updated = false;
  let muted = Boolean(store.get(MUTE_KEY)), explodeWaits = false, freedRetry = false, more = false, pace = [];
  let clock = 0, clockAt = Date.now(); // stops while the player's stop holds
  const sound = blips();
  const juice = (key) => { if (!muted) sound.play(key); };
  const mark = () => { dirty = true; };
  const s0 = () => game.state;
  const num = (id) => s0().seats.indexOf(id) + 1;
  const seatId = (n) => s0().seats[n - 1];
  const me = () => s0().human;
  const saveNotes = () => { notes.pages = p; notes.night = night ? { day: night.day, own: night.own, ...night.clock.keep() } : null; store.set(NOTES_KEY, notes); };
  function loadNotes() {
    const runId = matchKey(T, s0()), saved = store.get(NOTES_KEY);
    notes = saved?.runId === runId ? { ...blank(runId), ...saved } : { ...blank(runId), showMarks: saved?.showMarks !== false };
    ta.value = notes.draft;
  }

  // A save is named from what the player has read, so it never tells more than the page does.
  function nameSave(s) {
    if (s.phase === 'lobby') return LOBBY;
    const over = s.phase === 'end' && p.at === 'live' && !night && unread(s, p) === 0, f = factsOf(s, p.seen, { over });
    const won = isWolf(s.secret.roles[s.human]) === (s.winner === 'wolf');
    const dark = Boolean(night) || (s.phase === 'night' && unread(s, p) === 0);
    return saveName({ players: s.n, level: s.level, role: f.role, seat: s.seats.indexOf(s.human) + 1, day: f.day || s.day, when: over ? 'e' : dark ? 'n' : 'd', state: over ? (won ? 'w' : 'l') : f.iAmOut ? 'o' : '' });
  }

  // ---- the seats' models (community/ai-player-roster keeps them per seat on the platform)
  const roster = createRoster({ sdk, locale: lang, container: root, requiresTools: true, allowSpectate: false, minPlayers: 1, maxPlayers: AI_CONTEXTS.length, defaultActiveBots: AI_CONTEXTS.length,
    slots: AI_CONTEXTS.map((id) => ({ seatId: id, contextId: id, allowHuman: false })), personas: [], onChange: () => { if (!dark()) showModels(); mark(); } });
  sdk.on('dispose', () => roster.unmount());
  const rosterSeat = (ctx) => roster.getState().seats.find((x) => x.seatId === ctx) ?? null;
  const fullName = (x) => (x?.modelName ? (x.modelLane ? `${x.modelName} · ${x.modelLane}` : x.modelName) : '');
  // The table's own labels change only by day: a model switched at night would tell who had failed.
  function showModels() {
    shownModels = {};
    for (const x of roster.getState().seats) if (x.modelId && x.modelName) shownModels[x.seatId] = { full: fullName(x), short: x.modelName.split(/\s+/)[0] };
  }
  const dark = () => s0().phase === 'night' || Boolean(night);
  void roster.syncFromHost().then(() => { showModels(); mark(); }).catch(() => {});

  // ---- AI turns
  const turnUx = createTurnUx({ game, sdk, locale: lang, barrier: true, dismissible: false, onStatusChange: () => mark(), onSwitchModel: () => pickSeatModel(),
    seatModel: (state) => { const step = state?.error?.step; const x = rosterSeat(stepInfo(step)?.ctx); return x?.modelId ? fullName(x) : x?.modelName ? `${x.modelName} (follows the chat model)` : ''; } });
  sdk.on('dispose', () => turnUx.dispose());
  const live = () => game.capabilities.contexts && game.capabilities.saves;
  const HELD = ['needs_reconcile', 'locked', 'rate_limited', 'failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported'];
  const held = () => HELD.includes(turnUx.getState().status);
  const inFlight = () => busy || turnUx.getState().status === 'running';
  const failedCtx = () => stepInfo(game.turn.retryable?.()?.steps?.[0]?.step ?? turnUx.getState().error?.step)?.ctx ?? null;
  const seatOfCtx = (ctx) => s0().seats.find((id) => s0().ctx[id] === ctx) ?? null;
  // Votes, the election and the pack's picks go out as one plan for the seats up to the player's
  // turn, at most four: a plan's admission holds every seat's worst case at once.
  function batch(a) {
    const s = s0(), list = a.kind === 'vote' || a.kind === 'run' ? s.step.order.slice(s.step.at) : a.kind === 'night' && s.night.step === 'wolves' ? s.secret.pending : [a.seat];
    const out = [];
    for (const id of list) { if (id === me() || out.length >= 4) break; out.push(id); }
    return out.length ? out : [a.seat];
  }
  async function aiTurn(a) {
    const my = gen;
    if (s0().table.activeSeat !== a.seat) {
      const bound = game.dispatch('begin_turn', { seatId: a.seat }, { source: 'system' });
      if (!bound.ok) {
        // The core refuses while a restore runs or once the conversation needs restoring.
        const why = String(bound.error?.message ?? bound.error ?? '');
        if (refusal !== why) console.warn('AI seat could not start', why);
        refusal = why;
        if (/new game/i.test(why) && !barrier.restoreOffered) barrier.offerRestore();
        return;
      }
    }
    refusal = null;
    if (live()) {
      const table = T.attachTable(s0().table), at = Date.now(), seats = batch(a);
      // Night steps carry no actor label: nothing on the page may say who acts in secret.
      const steps = seats.map((id) => ({ ...table.buildTurnStep(id, { step: stepFor(s0(), id) }), actorLabel: a.kind === 'night' ? undefined : w('common.seatNo', { n: num(id) }) }));
      const r = await turnUx.execute(steps).catch((e) => { console.warn('AI seat turn did not run', e?.message || e); return null; });
      if (r && (a.kind === 'vote' || a.kind === 'run') && !held()) pace = [...pace, (Date.now() - at) / seats.length].slice(-30);
      return;
    }
    // Without AI contexts (a local preview) every seat plays its rule-book move.
    await wait(300);
    if (my === gen && s0().table.activeSeat === a.seat) { const m = autoMove(s0()); if (m) game.dispatch(m.name, m.args, { source: 'system' }); }
  }
  const blocked = () => !booted || barrier.blocked || picking || Boolean(game.locked) || held() || turnUx.getState().status === 'running' || Boolean(advice?.busy) || savesBusy;
  const ready = () => !roleUp && mayRun(s0(), p, { paused, fast: Boolean(fast) });
  async function drive() {
    if (busy || blocked() || explodeWaits || !ready()) return;
    const a = current(s0());
    if (a.kind === 'night' && !night) return;
    busy = true;
    try { await aiTurn(a); } finally { busy = false; mark(); }
  }

  // ---- the loop
  const inPlay = () => ['night', 'day', 'end'].includes(s0().phase);
  function beginNight(kept) {
    const s = s0(), order = nightSteps(s.n, s.level), role = s.secret.roles[me()];
    const step = !aliveIds(s).includes(me()) ? null : isWolf(role) ? 'wolves' : order.includes(role) ? role : null;
    const wolves = WOLF_TEAM.reduce((a, r) => a + (boardOf(s.n, s.level)[r] ?? 0), 0);
    night = { day: kept?.day ?? s.day, own: kept ? kept.own : step, acked: false,
      clock: createNight({ plan: kept?.plan ?? planNight({ order, wolves, pace: paceOf(pace), random: Math.random }), at: kept?.at ?? 0, own: kept ? kept.own : step, now: clock }) };
    Object.assign(ui, { sel: null, potion: undefined, packSay: '', signal: null });
    if (!kept) juice('night:start');
    saveNotes(); mark();
  }
  // The night waits while the player still reads what their own part brought.
  function ownResult() {
    const s = s0();
    if (night.own === 'seer') return s.secret.checks.some((c) => c.night === night.day && c.seer === me());
    if (night.own === 'wolves') return s.table.events.some((e) => e.round === night.day && e.channel === 'wolves' && e.action?.kind === 'attack');
    return false;
  }
  function runNight() {
    const s = s0(), plan = night.clock.keep().plan.map((x) => x.step);
    const engine = s.phase === 'night' && s.day === night.day ? plan.indexOf(s.night.step) : plan.length;
    const step = night.clock.view().step;
    if (night.clock.tick(clock, { engine, holding: !night.acked && ownResult(), fast: fast === 'dawn' })) { mark(); if (night.clock.view().step !== step) saveNotes(); }
    if (!night.clock.view().over) return;
    night = null; fast = null; showModels();
    const dawn = beatsOf(s).find((e) => e.seq > p.seen && e.action?.kind === 'dawn');
    if (dawn) juice(dawn.action.meta.out.length ? 'dawn:death' : 'dawn:safe');
    void game.save.checkpoint().catch(() => {});
    mark();
  }
  function turnTo(next) {
    if (next === p) return;
    const to = next.at;
    if (next.seen > p.seen) resumed = null;
    p = next; ui.sel = null; ui.explodeAsk = false;
    const e = to === 'live' ? null : beatsOf(s0()).find((x) => x.seq === to), k = e?.action?.kind;
    if (e && ['explode', 'shot', 'claw'].includes(k)) juice(k); else if (e?.action?.meta?.why && ['exile', 'tie', 'sheriff', 'badge-lost'].includes(k)) juice('vote:reveal');
    if (to === 'live' && s0().phase === 'end' && !night) { juice('match:end'); void game.save.checkpoint().catch(() => {}); }
    saveNotes(); mark();
  }
  function tick() {
    if (!booted) return;
    const now = Date.now(), s = s0();
    if (!paused && !barrier.blocked && !held()) clock += now - clockAt;
    clockAt = now;
    if (inPlay() && !roleUp) {
      if (!night && s.phase === 'night' && p.at === 'live' && unread(s, p) === 0) beginNight();
      if (night) runNight();
      if (!night) {
        if (fast === 'vote') {
          const stop = beatsOf(s).find((e) => e.seq > p.seen && e.kind !== 'speech' && e.kind !== 'pass');
          if (stop) { fast = null; endSkip(stop.seq); turnTo({ seen: stop.seq, at: stop.seq }); }
          else if (s.step?.kind === 'vote' || s.phase !== 'day') { fast = null; endSkip(Infinity); turnTo(toLatest(s, p)); }
          else turnTo(settle(s, p, { fast: true }));
        } else turnTo(settle(s, p));
      }
    }
    // A vote chosen before the player's turn came is cast the moment it does.
    const a = current(s);
    if (a?.seat === me() && a.kind === 'vote' && notes.queued !== undefined && !inFlight() && !game.locked) {
      const target = notes.queued;
      if (act('vote', { target: target ? seatId(target) : null })) saveNotes();
    }
    if (explodeWaits && !inFlight()) { explodeWaits = false; if (canExplode()) act('explode', {}); }
    const key = a && a.seat !== me() ? `${s.table.nextSeq}|${a.seat}|${a.kind}` : '';
    if (key !== watch.key) watch = { key, since: clock };
    if (!inPlay() || roleUp || !ready() || inFlight() || blocked()) idleSince = clock; else if (clock - idleSince > 60000) mark();
    if ((game.locked ?? null) !== (ui.locked ?? null)) { ui.locked = game.locked ?? null; mark(); }
    if (checked && !held()) checked = false;
    if (switched && now - switched > 8000) { switched = 0; mark(); }
    void drive();
    if (dirty) paint(); else paintClock();
  }
  let skipFrom = null;
  function endSkip(upTo) {
    const s = s0();
    ui.skipped = skipFrom === null ? [] : beatsOf(s).filter((e) => e.seq > skipFrom && e.seq <= upTo && e.kind === 'speech').map((e) => e.seq);
    skipFrom = null;
  }

  // ---- the player's moves
  const myTurn = (kind) => { const a = current(s0()); return a?.seat === me() && a.kind === kind; };
  const canExplode = () => { const s = s0(); return inPlay() && s.step?.kind === 'speak' && s.step.why !== 'last' && isWolf(s.secret.roles[me()]) && aliveIds(s).includes(me()); };
  function act(cmd, args) {
    const r = game.dispatch(cmd, args, { source: 'player' });
    if (r.ok) { ui.sel = null; if (cmd === 'vote') juice('vote:placed'); } else console.warn('Move refused', cmd, r.error?.message ?? r.error);
    mark();
    return r.ok;
  }
  function deal() {
    if (game.locked || inFlight()) return;
    // Every slot taken (older versions' saves count too): deleting one comes first.
    const rows = slotRows(), usage = slotUsage(), own = rows.find((x) => x.current);
    if (!own && usage.used >= usage.total) { savesNote = w('saves.fullFirst'); openSheet({ k: 'saves', del: true }); return; }
    if (!roomAsked && lowRoom(rows, own?.key ?? null, sdk.save?.limits?.()?.maxTotalBytes)) { roomAsked = true; savesNote = w('saves.lowRoom'); openSheet({ k: 'saves', del: true }); return; }
    enterFull();
    store.set(SETUP_KEY, { ...ui.setup, prefer: 'random' });
    const { players, level, prefer } = ui.setup;
    if (!act('deal', { players, level, prefer, lang })) return;
    juice('card:flip');
    p = startPages(); night = null; paused = false; fast = null; roleUp = true; updated = false; advice = null; pace = []; resumed = null;
    notes = { ...blank(matchKey(T, s0())), showMarks: notes.showMarks }; ta.value = '';
    Object.assign(ui, { sheet: null, sel: null, guess: [], skipped: [], open: new Set(), pin: 'seat', mind: 0 });
    saveNotes();
    void game.save.checkpoint().catch(() => {});
  }
  function confirmPick() {
    const m = model(), v = m.page.v, n = ui.sel, target = n ? seatId(n) : null;
    if (v === 'vote') { if (!n) return; notes.queued = n; saveNotes(); if (myTurn('vote') && !inFlight()) act('vote', { target }); ui.sel = null; mark(); return; }
    if (v === 'pick') { if (n) act('choose', { target }); return; }
    if (v !== 'night') return;
    const step = m.tonight.step;
    if (step === 'witch') { const use = ui.potion ?? (m.tonight.witch.save ? 'save' : 'none'); if (use === 'poison' && !n) return; act('night_choice', { use: use === 'none' ? 'pass' : use, target: use === 'poison' ? target : use === 'save' ? seatId(m.tonight.witch.victim) : null }); return; }
    if (!n) return;
    if (step === 'wolves') {
      const say = (root.querySelector('#wf-packsay')?.value ?? '').trim().slice(0, LIMITS.say);
      if (ui.signal && !m.tonight.signalled) game.dispatch('signal', { key: ui.signal }, { source: 'player' });
      act('night_choice', { use: 'kill', target, ...(say ? { say } : {}) });
    } else act('night_choice', { use: step === 'guard' ? 'guard' : 'check', target });
  }
  function skipPick() {
    const v = model().page.v;
    if (v === 'vote') { notes.queued = 0; saveNotes(); if (myTurn('vote') && !inFlight()) act('vote', { target: null }); mark(); }
    else if (v === 'pick') act('choose', { target: null });
    else if (v === 'night') act('night_choice', { use: 'pass', target: null });
  }
  function send() {
    const text = ta.value.trim();
    if (!text) { say(w('compose.writeFirst')); cnt.textContent = w('compose.writeFirst'); ta.focus(); return; }
    if ([...text].length > MAX_SPEECH || text.length > MAX_SPEECH || !myTurn('speak') || inFlight()) return;
    if (!act('speak', { text })) return;
    ta.value = ''; notes.draft = ''; saveNotes(); count();
  }
  const quoteOf = (x) => w('compose.quoteInsert', { seat: w('common.seatNo', { n: x.s }), text: x.q.trim().replace(/[。！？.!?]+$/, '').replace(/「/g, '『').replace(/」/g, '』') });
  function put(text) {
    const at = ta.selectionStart ?? ta.value.length, to = ta.selectionEnd ?? at;
    ta.value = ta.value.slice(0, at) + text + ta.value.slice(to);
    ta.setSelectionRange(at + text.length, at + text.length);
    notes.draft = ta.value; saveNotes(); count();
  }
  function count() {
    const n = ta.value.length;
    cnt.textContent = n > MAX_SPEECH ? w('compose.over', { n: n - MAX_SPEECH }) : w('compose.count', { n });
    cnt.classList.toggle('hot', n > MAX_SPEECH);
  }

  // The advisor's own context reads only what the player's seat can see. It is asked when the
  // player presses for it: every answer is charged.
  async function askAdvisor() {
    if (advice?.busy || inFlight() || !live()) return;
    advice = { busy: true }; mark();
    let out = null;
    try {
      const tags = Object.fromEntries(Object.entries(notes.marks).map(([n, k]) => [seatId(Number(n)), ADVISOR_TAG[k]]));
      const r = await sdk.context.run(ADVISOR, advisorVars(T, s0(), { tags, language: lang }), { tool: 'advise', instance: 'advisor' });
      out = r?.toolCall?.valid ? r.toolCall.args : null;
      if (!out) console.warn('Advisor answered without its tool', r?.status, r?.reasonCode || '', r?.toolCall?.error || '');
    } catch (e) { console.warn('Advisor did not answer', e?.code || e?.message || e); }
    advice = { busy: false, out, failed: !out }; mark();
  }

  // ---- models
  async function pickSeatModel(n) {
    const lobby = n && !inPlay(), wasHeld = held() || paused;
    const ctx = lobby ? AI_CONTEXTS[n - 1] : n ? s0().ctx[seatId(n)] : failedCtx() ?? s0().ctx[current(s0())?.seat];
    if (!ctx) return;
    const secret = !n && (dark() || current(s0())?.kind === 'choose');
    picking = true; mark();
    try {
      const r = await roster.pickModel(ctx, { title: secret ? w('models.switch') : w('models.switchSeat', { seat: lobby ? `AI ${n}` : w('common.seatNo', { n: n || num(seatOfCtx(ctx)) }) }) });
      if (r?.ok && !n && wasHeld) { ui.switchedSeat = num(seatOfCtx(ctx)); switched = Date.now(); void resumeTurn(); }
    } finally { picking = false; mark(); }
  }
  async function allModels(run) {
    if (modelsBusy) return;
    modelsBusy = true; mark();
    try { if (!(await run())?.ok) toast(w('saves.failed')); } catch { toast(w('saves.failed')); } finally { modelsBusy = false; mark(); }
  }

  // ---- stop, go on, try again, check
  function stop() {
    if (paused || !inPlay() || roleUp) return;
    paused = true; more = false; turnUx.stop(); mark();
  }
  async function resumeTurn() {
    paused = false; clockAt = Date.now(); mark();
    if (turnUx.getState().canRetry) await turnUx.retry().catch(() => {});
    mark();
  }
  async function check() {
    if (checking) return;
    checking = true; more = false; mark();
    try { await (turnUx.getState().status === 'needs_reconcile' ? turnUx.reconcile() : turnUx.recheck()); } catch (e) { console.warn('The check did not finish', e?.message || e); }
    checking = false; checked = held(); mark();
  }

  // ---- saves
  const slotRows = () => [...(game.slots?.list() ?? []), ...oldSaves(sdk.save, def.id)];
  const slotUsage = () => { const u = game.slots?.usage(); return { used: u?.usedKeys ?? 0, total: u?.totalKeys ?? MAX_SLOTS }; };
  const saveFull = () => ['slots_full', 'save_full'].includes(turnUx.getState().error?.key);
  async function onSaves(run, done) {
    if (savesBusy) return;
    if (inFlight()) { savesNote = w('saves.busy'); mark(); return; }
    savesBusy = true; savesNote = ''; mark();
    try { await run(); savesNote = done ?? ''; } catch (e) { console.warn('Save slot action failed', e?.code || e?.message || e); savesNote = w(e?.code === 'slot_busy' ? 'saves.busy' : 'saves.failed'); }
    savesBusy = false; mark();
  }
  async function deleteSave(key) {
    const full = saveFull(), row = slotRows().find((x) => x.key === key);
    if (!row) return;
    // Deleting is allowed while an AI answers: it touches no slot in use.
    savesBusy = true; mark();
    try {
      if (row.old) await sdk.save.remove(key); else await game.slots.remove(key);
      savesNote = ''; toast(w('saves.deleted'));
      if (row.old) freed();
      if (full) { ui.sheet = null; } else ui.sheet = { k: 'saves', del: true };
    } catch (e) { console.warn('The save was not deleted', e?.code || e?.message || e); savesNote = w('saves.failed'); }
    savesBusy = false; mark();
  }
  // A turn stopped because every slot was taken goes on by itself once a slot is free.
  function freed() {
    if (!saveFull()) { freedRetry = false; return; }
    const u = slotUsage();
    if (!freedRetry && u.used < u.total && turnUx.getState().canRetry) { freedRetry = true; void turnUx.retry().catch(() => {}); }
  }

  // ---- full screen: the platform's own button does it. It works only inside a tap, and a player
  // who left full screen is not put back.
  const fullBtn = () => { try { return document.querySelector('[data-lt="fullscreen"]'); } catch { return null; } };
  const isFull = () => fullBtn()?.getAttribute('aria-pressed') === 'true';
  let wasFull = false;
  function enterFull() { if (globalThis.matchMedia?.('(pointer: coarse)').matches && fullBtn() && !isFull() && !store.get(FULL_KEY)) fullBtn().click(); }
  const onFull = () => { const f = isFull(); if (wasFull && !f) store.set(FULL_KEY, true); if (f !== wasFull) { wasFull = f; mark(); } };
  document.addEventListener('fullscreenchange', onFull);
  sdk.on('dispose', () => document.removeEventListener('fullscreenchange', onFull));

  // ---- drawing
  let toastAt = 0;
  const say = (text) => { $('say').textContent = text; };
  function toast(text) { toastBox.textContent = text; toastBox.hidden = false; say(text); clearTimeout(toastAt); toastAt = setTimeout(() => { toastBox.hidden = true; }, 4000); }
  const artUrl = (key) => { try { return game.assets.url(key); } catch { return ''; } };
  const art = (key) => { const u = artUrl(key); return u ? `url('${u}')` : 'none'; };
  const waitedFor = () => (watch.key ? Math.floor((clock - watch.since) / 1000) : 0);
  let slotsSeen = null;
  function model() {
    const s = s0(), st = turnUx.getState(), playing = inPlay();
    const role = playing ? s.secret.roles[me()] : null;
    if (ui.sheet?.k === 'saves' || ui.sheet?.k === 'menu' || !slotsSeen) slotsSeen = { ...slotUsage(), rows: ui.sheet?.k === 'saves' ? slotRows().sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)) || (b.savedAt ?? 0) - (a.savedAt ?? 0)) : [] };
    const view = { ...ui, ran: notes.ran, waited: waitedFor(), muted, full: fullBtn() ? isFull() : null, stopping: Boolean(st.stopping), stopped: paused && !st.stopping, fast: Boolean(fast), advice,
      advisorOn: playing && ui.setup.advisor && live() && aliveIds(s).includes(me()), canAdvise: live() && playing && !inFlight(), canExplode: Boolean(role) && isWolf(role) && canExplode(), updated,
      ownModels: Object.keys(shownModels).length > 0, modelsBusy, savesBusy, savesNote, slots: { ...slotsSeen, unsaved: saveFull() }, canSaveCopy: playing && Boolean(game.slots), canSkip: false,
      model: (n) => shownModels[s.ctx?.[seatId(n)]]?.short ?? '', modelName: (n) => shownModels[s.ctx?.[seatId(n)]]?.full || w('models.followChat'),
      lobbyModel: (n) => { const x = rosterSeat(AI_CONTEXTS[n - 1]); return x?.modelId ? fullName(x) : ''; }, titles: Object.fromEntries(Object.entries(TITLES).map(([k, t]) => [k, old[t]])) };
    const m = modelOf({ s, p, notes, ui: view, lang, art, artUrl, layout, night: night?.clock.view() ?? null, role: roleUp });
    view.canSkip = m.iAmOut && ['read', 'wait'].includes(m.page.v) && (m.page.e?.phase ?? m.page.why) === 'day' && !fast;
    return m;
  }
  function barNow(m) {
    const s = s0(), a = current(s), st = turnUx.getState();
    if (!inPlay() || roleUp) return null;
    const ctx = held() ? failedCtx() : null, seat = ctx ? seatOfCtx(ctx) : a && a.seat !== me() ? a.seat : null;
    // An AI's choice (a shot, the badge) is waited for without saying whose it is.
    const secret = a?.kind === 'choose' && a.seat !== me(), hidden = m.night || dark() || secret;
    return statusOf({ turn: st, seat: seat && !hidden ? num(seat) : 0, night: m.night || dark(), secret, speech: a?.kind === 'speak', paused, waited: busy && ready() ? waitedFor() : 0, idle: (clock - idleSince) / 1000, saveFull: saveFull(), out: m.iAmOut,
      checking, checked, reconnect, switched: Boolean(switched), resume: resumed }, w);
  }
  const REGIONS = {};
  // Fill a region only when it reads differently, and keep the focus on the same control.
  function fill(key, html) {
    if (REGIONS[key] === html) return false;
    REGIONS[key] = html;
    const node = box[key], f = node.contains(document.activeElement) ? document.activeElement : null, d = f?.dataset;
    const typed = f?.tagName === 'INPUT' ? { v: f.value, a: f.selectionStart, b: f.selectionEnd } : null;
    node.innerHTML = html;
    if (!f) return true;
    const next = f.id ? node.querySelector('#' + f.id) : d.note ? node.querySelector(`[data-note="${d.note}"]`) : d.a ? node.querySelector(`[data-a="${d.a}"]${d.n ? `[data-n="${d.n}"]` : ''}${d.k ? `[data-k="${d.k}"]` : ''}${d.i ? `[data-i="${d.i}"]` : ''}`) : null;
    next?.focus({ preventScroll: true });
    if (typed && next) { next.value = typed.v; next.setSelectionRange(typed.a, typed.b); }
    return true;
  }
  let pageKey = '', cur = null, shown = null, bar = null;
  function paint() {
    if (!booted) return;
    // The player's own move may have brought new pages: turn to the first of them before drawing,
    // or the live page would show for a moment what those pages are about to tell.
    if (inPlay() && !roleUp && !night && !fast) turnTo(settle(s0(), p));
    dirty = false;
    const m = model();
    shown = m; cur = screenOf(m); bar = barNow(m);
    const v = m.page, key = [v.v, v.e?.seq ?? '', v.why ?? '', m.next ?? '', m.tonight?.step ?? '', Boolean(cur.ack), s0().match].join('|'), turned = key !== pageKey;
    pageKey = key;
    root.classList.toggle('night', m.night); root.classList.toggle('v-pick', Boolean(cur.pick)); root.classList.toggle('v-compose', Boolean(cur.comp)); root.classList.toggle('still', !turned);
    app.className = cur.wide ? 'wide' : '';
    app.style.setProperty('--u', (cur.u ?? 246) + 'px'); app.style.setProperty('--k', cur.k ?? '0px');
    fill('top', topBar(m, cur));
    fill('scene', cur.sc?.h ?? ''); box.scene.className = cur.sc?.cls ?? '';
    const y = box.stage.scrollTop;
    const wideBar = cur.wide ? `<div class="bar">${cur.act ?? ''}</div>` : '';
    if (fill('stage', cur.h + wideBar)) { mentionAt = -1; box.stage.scrollTop = turned ? 0 : y; }
    let acts = cur.wide ? '' : cur.act ?? '';
    if (!cur.wide && cur.nx && !cur.act) acts = `${v.v === 'read' ? `<button class="btn rd" data-a="prev">${w('common.previous')}</button>` : ''}${m.ui.canSkip ? `<button class="btn rd" data-a="ff">${w('watch.ffToVote')}</button>` : ''}<button class="btn rd" id="wf-nx2"></button>`;
    fill('actions', acts);
    box.actions.style.display = acts && ((cur.act && !cur.comp) || layout.desk) ? '' : 'none';
    // The speech box: at hand on every page where the player still has something to say.
    const showPen = !m.iAmOut && ['read', 'wait', 'compose'].includes(v.v);
    if (pen.hidden === showPen) pen.hidden = !showPen;
    const d = dockOf(m, cur);
    box.dock.className = d.cls;
    for (const [k, x] of Object.entries(d.vars ?? {})) box.dock.style.setProperty(k, x);
    if (fill('dock', d.h)) nxSeen = '';
    const canNext = Boolean(cur.nx && cur.nx !== 'none' && !cur.wide && !cur.pick && !cur.comp);
    fill('status', barOf(bar, m, { beside: canNext, open: more }));
    if (bar && bar.title !== barSaid) say([bar.title, bar.lead, bar.body].filter(Boolean).join(' '));
    barSaid = bar?.title ?? '';
    paintSide(m, turned);
    fill('zoom', box.zoom.hidden ? '' : zoomOf(m)); box.zoom.style.setProperty('--zc', Math.ceil(m.n / 2));
    fill('lock', game.locked ? lockOf(m, game.locked === 'newer_progress' ? 'HR-NEWER-SAVE' : 'HR-SAVE-UNCHECKED') : '');
    for (const k of ['stage', 'side', 'tbl', 'dock', 'actions', 'status']) box[k].inert = Boolean(game.locked);
    pen.inert = Boolean(game.locked);
    paintClock(); fit(); sliders();
  }
  let barSaid = '', nxSeen = '', mentionAt = -1;
  function paintSide(m, turned) {
    const use = layout.side && !cur.wide, sheet = ui.sheet && (ui.sheet.k !== 'watch') ? ui.sheet : null;
    const html = sheet ? panelOf(m, sheet) : use ? sideOf(m, cur) : '';
    const target = use ? 'side' : 'sheet', y = box[target].scrollTop, x = box[target].querySelector('.tw')?.scrollLeft;
    box.sheet.hidden = !(sheet && !use);
    const showing = sheet ? 'seat' : ui.pin === 'watch' && !m.iAmOut ? 'seat' : ui.pin;
    const changed = fill('side', use ? sideTabs(m, showing) + html : '');
    const opened = fill('sheet', use ? '' : html);
    const k = JSON.stringify(sheet), fresh = k !== ui.sheetSeen; ui.sheetSeen = k;
    if (changed || opened) { box[target].scrollTop = fresh || (turned && !sheet) ? 0 : y; if (x) { const tw = box[target].querySelector('.tw'); if (tw) tw.scrollLeft = x; } }
    fill('tbl', layout.big && !cur.wide ? `<div class="pb"><h2>${w('records.tabTable')}</h2>${tableOf(m)}</div>` : '');
  }
  // The parts that count seconds, without touching the rest.
  function paintClock() {
    if (!cur || !shown) return;
    const s = waitedFor(), slow = Math.floor(s / 5);
    shown.ui.waited = s;
    const wt = $('wt'); if (wt) { const text = waited(shown); if (wt.textContent !== text) wt.textContent = text; }
    if (slow !== ui.slow) { ui.slow = slow; const b = barNow(shown); if (JSON.stringify(b) !== JSON.stringify(bar)) mark(); }
    if (turnUx.getState().status === 'rate_limited') mark();
    if (cur.wide || cur.pick) return;
    const n1 = nextOf(shown, cur, bar), n2 = nextOf(shown, cur, bar, { small: true }), key = n1.cls + n1.a + n1.h;
    if (key === nxSeen) return;
    nxSeen = key;
    const a = $('nx'), b = $('nx2');
    if (a) { a.className = 'next ' + (n1.cls === 'fix' ? 'fix' : n1.cls); a.innerHTML = n1.h; a.dataset.a = n1.a; a.disabled = !n1.a; }
    if (b) { b.className = 'btn rd ' + (n2.cls === 'fix' ? 'fix' : n2.cls === 'wait' ? '' : 'go'); b.innerHTML = n2.h; b.dataset.a = n2.a; b.disabled = !n2.a; }
  }
  // A row that would show only its top half under the speech starts below the fold instead.
  function fit() {
    const after = box.stage.querySelector('.after');
    if (!after || box.stage.scrollTop > 4) return;
    const kids = [...after.children], top = box.stage.getBoundingClientRect().top, H = box.stage.clientHeight;
    for (const k of kids) if (k.dataset.fit) { k.style.marginTop = ''; delete k.dataset.fit; }
    for (let i = 0; i < kids.length; i++) {
      const e = kids[i], nx = kids[i + 1], end = e.tagName === 'H2' && nx ? (nx.tagName === 'UL' ? nx.firstElementChild : nx) : e.tagName === 'UL' ? e.firstElementChild : e;
      const t = e.getBoundingClientRect().top - top, b = end.getBoundingClientRect().bottom - top;
      if (t >= H) break;
      if (b > H) { e.style.marginTop = Math.ceil(H - (kids[i - 1] ? kids[i - 1].getBoundingClientRect().bottom - top : t) + 2) + 'px'; e.dataset.fit = '1'; break; }
    }
  }
  function sliders() {
    for (const h of root.querySelectorAll('.hs')) { const c = h.firstElementChild, [r, l] = h.querySelectorAll('.hr'); r.hidden = c.scrollLeft + c.clientWidth >= c.scrollWidth - 4; l.hidden = c.scrollLeft < 4; }
  }
  function measure() {
    const W = root.clientWidth, H = root.clientHeight;
    if (!W || !H) return;
    const side = W >= 700 && H >= 500, next = { side, desk: W >= 1100 && H >= 500, big: W >= 1700 && H >= 500, strip: !side && !(W >= 600 && H <= 499) };
    if (JSON.stringify(next) !== JSON.stringify(layout)) { layout = next; mark(); } else { fit(); sliders(); }
  }

  // ---- taps
  let lastFocus = null;
  const sideUsed = () => layout.side && !cur?.wide;
  function openSheet(sheet) { if (!ui.sheet) lastFocus = document.activeElement; zoom(false); ui.sheet = sheet; if (sheet.k !== 'saves') savesNote = ''; mark(); paintNow(); if (!sideUsed()) box.sheet.querySelector('[data-a="close"]')?.focus({ preventScroll: true }); }
  const paintNow = () => paint();
  function zoom(on) { if (box.zoom.hidden === !on) return; box.zoom.hidden = !on; mark(); }
  const records = (tab) => { if (sideUsed() && ['t', 'w'].includes(tab)) { ui.pin = tab === 't' ? 'table' : 'watch'; ui.sheet = null; mark(); } else { ui.rtab = tab; openSheet({ k: 'rec' }); } };
  const ACT = {
    next() { turnTo(forward(s0(), p)); }, prev() { turnTo(back(s0(), p)); },
    enter() { roleUp = false; mark(); }, deal, ok: confirmPick, skip: skipPick, send, stop,
    ack() { if (night) { night.acked = true; mark(); } },
    sel(d) { ui.sel = Number(d.n); if (ui.sheet) ui.sheet = null; mark(); }, potion(d) { ui.potion = d.k; ui.sel = null; mark(); }, signal(d) { ui.signal = ui.signal === d.k ? null : d.k; ui.packSay = root.querySelector('#wf-packsay')?.value ?? ''; mark(); },
    run(d) { const join = d.k === '1'; if (act('run', { join })) { notes.ran = join; saveNotes(); } }, dir(d) { act('choose', { target: null, dir: Number(d.k) }); },
    ex(d) { if (d.k !== '2') { ui.explodeAsk = d.k === '1'; mark(); return; } ui.explodeAsk = false; ui.sheet = null; if (inFlight()) { explodeWaits = true; turnUx.stop(); } else act('explode', {}); mark(); },
    retry() { void resumeTurn(); }, resume() { void resumeTurn(); }, check() { void check(); }, clear() { switched = 0; resumed = null; mark(); }, more() { more = !more; mark(); },
    copy() { const text = [w('error.reportTitle'), (dark() || current(s0())?.kind === 'choose') && inPlay() ? bar?.code : turnUx.reportText() || bar?.code].filter(Boolean).join('\n'); void navigator.clipboard?.writeText(text).then(() => toast(w('error.copied')), () => {}); },
    seat(d) { openSheet({ k: 'seat', n: Number(d.n), t: d.t }); }, me() { openSheet({ k: 'seat', n: num(me()) }); }, src(d) { openSheet({ k: 'src', i: Number(d.i), q: d.q }); },
    rec() { if (ui.rtab === 'w' && !shown.iAmOut) ui.rtab = 't'; openSheet({ k: 'rec' }); }, table() { records('t'); }, watch() { records('w'); }, menu() { openSheet({ k: 'menu' }); }, adv() { openSheet({ k: 'adv' }); }, saves() { openSheet({ k: 'saves' }); }, models() { openSheet({ k: 'models' }); }, skipped() { openSheet({ k: 'skip' }); },
    close() { ui.sheet = null; ui.explodeAsk = false; mark(); paintNow(); if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true }); },
    pin(d) { ui.pin = d.k; ui.sheet = null; mark(); }, tab(d) { ui.tab = d.k; if (ui.sheet?.t) ui.sheet = { ...ui.sheet, t: undefined }; mark(); }, rtab(d) { ui.rtab = d.k; mark(); paintNow(); box[sideUsed() ? 'side' : 'sheet'].scrollTop = 0; },
    open(d) { const i = Number(d.i); if (!ui.open.delete(i)) ui.open.add(i); mark(); },
    mark(d) { if (notes.marks[d.n] === d.k) delete notes.marks[d.n]; else notes.marks[d.n] = d.k; saveNotes(); mark(); }, show() { notes.showMarks = !notes.showMarks; saveNotes(); mark(); },
    hl(d) {
      if (!getSelection().isCollapsed) return;
      const i = Number(d.i), k = Number(d.k), at = notes.lines.findIndex((x) => x.i === i && x.k === k);
      if (at >= 0) notes.lines.splice(at, 1);
      else { const r = shown.rows.find((x) => x.i === i), q = sentencesOf(r?.x ?? '')[k]?.trim(); if (!q) return; notes.lines.push({ i, k, s: r.s, d: r.d, ph: r.ph, q }); notes.lines.sort((a, b) => a.i - b.i || a.k - b.k); }
      say(w(at >= 0 ? 'hl.removed' : 'hl.added')); saveNotes(); mark();
    },
    ins(d) { const x = notes.lines.find((l) => l.i === Number(d.i) && l.k === Number(d.k)); if (x) { put(quoteOf(x)); say(w('quote.added')); } }, qk(d) { put(d.q); },
    mej() {
      const l = [...box.stage.querySelectorAll('.atme')], b = box.stage.querySelector('.meflag');
      if (!l.length) return;
      mentionAt = (mentionAt + 1) % l.length;
      l.forEach((x, i) => x.classList.toggle('at', i === mentionAt));
      b.classList.add('on'); b.firstElementChild.textContent = w(l.length > 1 ? 'read.mentionAtNext' : 'read.mentionAt', { i: mentionAt + 1, n: l.length });
      l[mentionAt].scrollIntoView({ block: 'center' }); say(l[mentionAt].textContent);
    },
    hs(d, e) { const c = e.target.closest('.hs').firstElementChild; c.scrollLeft += Number(d.k) * c.clientWidth * 0.8; sliders(); },
    strip(d, e) {
      if (!box.zoom.hidden) { zoom(false); return; }
      // Straight to the seat when the tap is on a number; between two, or by keyboard, enlarge first.
      const r = box.dock.querySelector('.strip').getBoundingClientRect(), W = r.width / shown.n, x = (e.clientX - r.left) / W, n = Math.min(shown.n, Math.max(1, Math.ceil(x)));
      if (e.detail && (W >= 44 || Math.abs(x - n + 0.5) <= 0.25)) { ACT.seat({ n }); return; }
      zoom(true); paintNow(); say(w('dock.zoomed')); if (!e.detail) box.zoom.querySelector('button')?.focus();
    },
    guess(d) { const n = Number(d.n), at = ui.guess.indexOf(n); if (at >= 0) ui.guess.splice(at, 1); else if (ui.guess.length < shown.guess.full) ui.guess.push(n); else say(w('watch.maxPick', { n: shown.guess.full })); mark(); },
    lockg() { const g = { d: shown.day, n: shown.night, l: [...ui.guess].sort((a, b) => a - b) }; notes.guesses = [...notes.guesses.filter((x) => x.d !== g.d || x.n !== g.n), g]; say(w('watch.saved')); saveNotes(); mark(); },
    peek(d) { ui.peekAsk = d.k === '1'; if (d.k === '2') { notes.peek = true; saveNotes(); } mark(); },
    ff() { if (night) fast = 'dawn'; else { fast = 'vote'; skipFrom = p.seen; } mark(); },
    mind(d) { ui.mind = ui.mind === Number(d.n) ? 0 : Number(d.n); mark(); },
    players(d) { ui.setup.players = Number(d.n); if (!BOARDS[d.n][ui.setup.level]) ui.setup.level = levelsFor(Number(d.n)).at(-1); fixPrefer(); }, level(d) { ui.setup.level = d.k; fixPrefer(); }, prefer(d) { ui.setup.prefer = d.k; mark(); }, advisor0() { ui.setup.advisor = !ui.setup.advisor; mark(); },
    again(d) { if (d.k !== 'role') ui.setup.prefer = 'random'; void newGame(); },
    model(d) { void pickSeatModel(d.n ? Number(d.n) : undefined); }, mall() { void allModels(() => roster.clearSeatModels()); }, mrnd() { void allModels(() => roster.randomizeSeatModels()); }, advise() { void askAdvisor(); },
    fs() { fullBtn()?.click(); setTimeout(onFull, 300); }, snd() { muted = !muted; store.set(MUTE_KEY, muted); mark(); },
    svdel() { savesNote = ''; ui.sheet = { k: 'saves', del: !ui.sheet.del }; mark(); }, svask(d) { ui.sheet = { ...ui.sheet, ask: d.i || undefined }; mark(); }, svdel1(d) { void deleteSave(d.i); },
    svcopy() { void onSaves(() => game.slots.saveAs(), w('saves.copied')); },
    svload(d) {
      if (!d.i) { ui.sheet = { k: 'saves' }; mark(); return; }
      if (d.k !== 'yes' && ['night', 'day'].includes(s0().phase)) { ui.sheet = { k: 'saves', load: d.i }; mark(); return; }
      void onSaves(async () => { await game.slots.load(d.i); ui.sheet = null; });
    },
  };
  const fixPrefer = () => { if (ui.setup.prefer !== 'random' && !boardOf(ui.setup.players, ui.setup.level)[ui.setup.prefer]) ui.setup.prefer = 'random'; mark(); };
  async function newGame() {
    if (inFlight()) return;
    game.save.startNew(seed());
    night = null; roleUp = false; p = startPages(); Object.assign(ui, { sheet: null, sel: null, mind: 0 }); loadNotes(); mark();
  }
  root.addEventListener('click', (e) => {
    if (!box.zoom.hidden && !e.target.closest('#wf-zoom,.strip')) zoom(false);
    const b = e.target.closest('[data-a]');
    if (!b || !b.dataset.a || b.disabled || !root.contains(b) || (game.locked && b.dataset.a !== 'copy')) return;
    ACT[b.dataset.a]?.(b.dataset, e);
    if (dirty) paintNow();
  });
  // A quote or a quick line goes in at the caret: the tap must not take the focus from the box.
  root.addEventListener('mousedown', (e) => { if (document.activeElement === ta && e.target.closest('.qc,.chips [data-a=qk],[data-a=ins]')) e.preventDefault(); });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t === ta) { notes.draft = ta.value; saveNotes(); count(); }
    else if (t.dataset?.note) { notes.memo[t.dataset.note] = t.value; saveNotes(); }
    else if (t.id === 'wf-packsay') ui.packSay = t.value;
  });
  root.addEventListener('scroll', (e) => { if (e.target.classList?.contains('chips')) sliders(); }, true);
  const onKey = (e) => {
    if (!booted || barrier.blocked || game.locked || picking || !cur) return;
    if (e.key === 'Escape') { if (!box.zoom.hidden) zoom(false); else if (ui.sheet) ACT.close(); return; }
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName ?? '')) return;
    if (e.target?.id === 'wf-speech' && ['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
      const l = [...e.target.querySelectorAll('.s')]; let i = l.findIndex((x) => x.classList.contains('kb'));
      e.preventDefault();
      if (e.key === 'Enter') { l[i]?.click(); return; }
      l[i]?.classList.remove('kb'); i = Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      l[i]?.classList.add('kb'); l[i]?.scrollIntoView({ block: 'nearest' }); say(l[i]?.textContent ?? ''); return;
    }
    const k = '1234567890-='.indexOf(e.key);
    if (k >= 0 && !cur.wide && k < shown.n) { if (cur.pick) root.querySelector(`.cand[data-n="${k + 1}"]:not(:disabled)`)?.click(); else ACT.seat({ n: k + 1 }); }
    else if (e.key === 'ArrowRight') $('nx')?.click(); else if (e.key === 'ArrowLeft' && shown.page.v === 'read') ACT.prev(); else return;
    if (dirty) paintNow();
  };
  document.addEventListener('keydown', onKey);

  // ---- lifecycle
  let timer = null;
  const ro = new ResizeObserver(measure);
  const startClock = () => { clockAt = Date.now(); timer ??= setInterval(tick, TICK_MS); };
  const stopClock = () => { clearInterval(timer); timer = null; };
  root.style.setProperty('--wf-soft-day', art('bg-day-soft')); root.style.setProperty('--wf-soft-night', art('bg-night-soft'));
  const barrier = createBarrier({ sdk, game, root, needs: [],
    mount: async () => { booted = true; ro.observe(root); measure(); startClock(); paintNow(); },
    unmount: () => { booted = false; stopClock(); gen++; }, onNewGame: () => { void newGame(); } });
  sdk.on('dispose', () => { booted = false; stopClock(); ro.disconnect(); document.removeEventListener('keydown', onKey); barrier.dispose(); sound.close(); });

  // A restored match opens on the last page this device read; without a record, on the newest.
  function resume() {
    const s = s0();
    gen++; night = null; paused = false; fast = null; roleUp = false; ui.sheet = null; ui.sel = null; ui.guess = []; ui.skipped = [];
    loadNotes(); count();
    if (!inPlay()) { p = startPages(); mark(); return; }
    const r = resumePages(s, notes.pages);
    p = { seen: r.seen, at: notes.pages && notes.pages.at === 'live' && unread(s, r) === 0 ? 'live' : r.at };
    const kept = notes.night;
    if (kept && kept.day === s.day) { p = { ...p, at: 'live' }; beginNight(kept); }
    else if (s.phase === 'night' && unread(s, p) === 0 && r.fresh) p = { ...p, at: 'live' };
    const f = factsOf(s, p.seen), last = f.rows.at(-1);
    if (last && !night) { const top = Object.entries(suspicion(f)).sort((a, b) => b[1].length - a[1].length)[0]; resumed = { day: last.day, seat: num(last.seat), top: top ? [num(top[0]), top[1]] : null }; }
    turnUx.refresh(); showModels(); mark();
  }
  game.on('state:change', (e) => { if (e.reason === 'restore') resume(); else mark(); });
  game.on('slots:change', () => { slotsSeen = null; freed(); mark(); });

  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (!restored && !barrier.restoreOffered && game.save.startNew(seed()) === false) barrier.offerRestore();
  // This chat was playing a match of the version before: say why it is not here.
  if (!restored) { const here = await currentChat(); updated = oldSaves(sdk.save, def.id).some((x) => x.conversation && x.conversation === here); }
  if (restored) resume(); else { loadNotes(); count(); }
  const settling = game.turn.pending?.() ? setTimeout(() => { reconnect = true; mark(); }, 1500) : null;
  await barrier.mounted();
  if (!booted) { booted = true; ro.observe(root); measure(); startClock(); }
  await game.turn.resume().catch(() => null);
  clearTimeout(settling); reconnect = false;
  turnUx.refresh();
  mark(); paintNow();

  async function currentChat() {
    try { return (await sdk.archive.list()).items.find((x) => x.isCurrent)?.id ?? null; } catch { return null; }
  }
}
export { LOOKS, PERSONAS, chooseOptions, livePage, holds };
