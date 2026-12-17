// Headless core of official/game-turn-ux: one status for "can the player act now",
// driven by game-core's direct turn path. execute(steps) runs game.turn.run(steps)
// with no quote and no confirmation, then maps the result to one status. No DOM.
//
// Ten public statuses (components-spec §3.3). A failure whose charge cannot be known
// (charged null or not settled) is reported as 'failed_charged' with charge 'unknown':
// that status never claims an amount, only points at the host record, which is the
// honest thing to show when the outcome is unknown. state.charge tells the three apart:
// 'none' (settled, nothing charged), 'some' (charged > 0), 'unknown'.

export const STATUSES = Object.freeze(['ready', 'invalid_input', 'running', 'insufficient', 'tool_unsupported',
  'rate_limited', 'needs_reconcile', 'locked', 'failed_uncharged', 'failed_charged']);

const SUCCESS = new Set(['applied', 'fallback']);
const LOCKS = new Set(['newer_progress', 'progress_unverified']);
const TOOL_CODES = new Set(['MODEL_UNSUPPORTED', 'tool_mode_unsupported']);
const WAIT_CODES = new Set(['RATE_LIMITED', 'PAUSED']);

const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const freeze = (x) => Object.freeze(x);

/** The first row that did not succeed, or null. */
function failingRow(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  return rows.find((r) => object(r) && !SUCCESS.has(r.status)) || null;
}

/** 'none' | 'some' | 'unknown' for a whole turn result. */
export function chargeOf(result) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const total = result?.charged;
  if ((Number.isFinite(total) && total > 0) || rows.some((r) => Number.isFinite(r?.charged) && r.charged > 0)) return 'some';
  if (total === 0 && rows.every((r) => r?.charged === 0 && r?.settled === true)) return 'none';
  return 'unknown';
}

/**
 * @param {{ game: object, sdk?: object, onStatusChange?: (state: object) => void, barrier?: boolean,
 *   setTimer?: (fn: Function, ms: number) => unknown, clearTimer?: (id: unknown) => void }} options
 *   barrier: true when official/game-barrier is on the card. Main-chat failures and the
 *   locks are then the barrier's; this core stays 'ready' for them.
 */
export function createTurnUxCore({ game, onStatusChange, barrier = false, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!game || !game.turn || typeof game.turn.run !== 'function' || typeof game.turn.pending !== 'function') {
    throw new TypeError('game-turn-ux: game with turn.run and turn.pending is required');
  }
  let state = freeze({ status: 'ready' });
  let timer = null, live = true, turnNo = 0, running = null;
  const log = [], offs = [];

  function set(next) {
    if (!live) return;
    const same = next.status === state.status && next.actorLabel === state.actorLabel && next.retryAfterSec === state.retryAfterSec &&
      next.message === state.message && next.charge === state.charge && next.code === state.code;
    if (same) return;
    state = freeze({ ...next });
    if (typeof onStatusChange === 'function') { try { onStatusChange(state); } catch { /* card bug */ } }
  }
  function stopTimer() { if (timer !== null) { clearTimer(timer); timer = null; } }

  // The platform gave no wait time: show rate_limited without a number and return to
  // ready after a fixed pause, so a card that disables its button there never sticks.
  const QUIET_WAIT_MS = 15000;
  function quietWait(code) {
    stopTimer();
    set({ status: 'rate_limited', code });
    timer = setTimer(() => {
      timer = null;
      if (live && state.status === 'rate_limited') set({ status: 'ready' });
    }, QUIET_WAIT_MS);
  }

  function countdown(seconds, code) {
    stopTimer();
    let left = seconds;
    set({ status: 'rate_limited', retryAfterSec: left, code });
    const tick = () => {
      timer = null;
      if (!live || state.status !== 'rate_limited') return;
      left -= 1;
      if (left <= 0) { set({ status: 'ready' }); return; }
      set({ status: 'rate_limited', retryAfterSec: left, code });
      timer = setTimer(tick, 1000);
    };
    timer = setTimer(tick, 1000);
  }

  function lockStatus() {
    const reason = game.locked;
    return LOCKS.has(reason) ? reason : null;
  }

  // Maps a finished (or thrown) turn to the next status.
  function settle(result) {
    stopTimer();
    const lock = lockStatus();
    const row = failingRow(result);
    if (lock || (row && LOCKS.has(row.error))) {
      return barrier ? set({ status: 'ready' }) : set({ status: 'locked', code: lock || row.error });
    }
    if (!row) return set({ status: 'ready' });
    if (barrier && row.channel === 'main') return set({ status: 'ready' }); // the barrier's B1/B2 dialogs own these
    const code = typeof row.error === 'string' ? row.error : undefined;
    if (code === 'cancelled') return set({ status: 'ready' });
    if (code === 'INSUFFICIENT') return set({ status: 'insufficient', code });
    if (TOOL_CODES.has(code)) return set({ status: 'tool_unsupported', code });
    if (WAIT_CODES.has(code)) {
      const s = Number(row.retryAfter);
      return Number.isSafeInteger(s) && s > 0 ? countdown(s, code) : quietWait(code);
    }
    // An unresolved step: the outcome must be checked before another turn can start.
    if (row.status === 'unknown' && hasPending()) return set({ status: 'needs_reconcile', code });
    const charge = chargeOf(result);
    return set({ status: charge === 'none' ? 'failed_uncharged' : 'failed_charged', charge, code });
  }

  function hasPending() {
    try { return !!game.turn.pending(); } catch { return false; }
  }

  // Reads local state only: game.turn.pending() and game.locked never touch the network.
  function refresh() {
    if (!live || running) return state;
    const lock = lockStatus();
    if (lock) { if (!barrier) set({ status: 'locked', code: lock }); return state; }
    if (hasPending()) { if (!barrier) set({ status: 'needs_reconcile' }); return state; }
    if (state.status === 'needs_reconcile' || state.status === 'locked') set({ status: 'ready' });
    return state;
  }

  function labelOf(steps, index) {
    const s = steps[Math.min(index, steps.length - 1)];
    return typeof s?.actorLabel === 'string' && s.actorLabel ? s.actorLabel : undefined;
  }

  /** Runs the steps directly. Resolves to the TurnResult, or null when the player cannot act now. */
  async function execute(steps) {
    if (!live || running || !Array.isArray(steps) || !steps.length) return null;
    if (['needs_reconcile', 'locked'].includes(state.status) || (state.status === 'rate_limited' && timer !== null)) return null;
    stopTimer();
    turnNo += 1;
    const turn = turnNo;
    running = { steps, index: 0, turn };
    set({ status: 'running', actorLabel: labelOf(steps, 0) });
    const plain = steps.map(({ step, input, instance }) => ({ step, ...(input === undefined ? {} : { input }), ...(instance === undefined ? {} : { instance }) }));
    let result;
    try {
      result = await game.turn.run(plain);
    } catch (error) {
      running = null;
      log.push(freeze({ turn, step: steps[0].step, actorLabel: labelOf(steps, 0), status: 'error' }));
      if (lockStatus()) { settle(null); throw error; }
      if (hasPending()) { if (!barrier) set({ status: 'needs_reconcile' }); else set({ status: 'ready' }); throw error; }
      // Thrown before or around sending: nothing proves a charge either way.
      set({ status: 'failed_charged', charge: 'unknown', code: 'error' });
      throw error;
    }
    running = null;
    // Rows follow the steps in order (repairs reuse the same step), so the label comes from the same position.
    for (const [i, r] of (Array.isArray(result?.rows) ? result.rows : []).entries()) {
      log.push(freeze({ turn, step: String(r?.step ?? ''), actorLabel: labelOf(steps, i), status: String(r?.status ?? 'unknown') }));
    }
    settle(result);
    return result;
  }

  /** Only from the player's click: asks the platform how the unfinished turn ended. */
  async function reconcile() {
    if (!live || running || typeof game.turn.resume !== 'function') return null;
    running = { steps: [], index: 0, turn: turnNo };
    set({ status: 'running' });
    let result;
    try { result = await game.turn.resume({ manual: true }); } catch (error) {
      running = null;
      set({ status: 'needs_reconcile', code: 'error' });
      throw error;
    } finally { running = null; }
    if (result === null) { set({ status: 'ready' }); refresh(); return null; }
    settle(result);
    return result;
  }

  function setInvalid(message) {
    if (!live || running || !['ready', 'invalid_input'].includes(state.status)) return false;
    set({ status: 'invalid_input', message: typeof message === 'string' ? message : undefined });
    return true;
  }
  function clearInvalid() { if (state.status === 'invalid_input') set({ status: 'ready' }); }

  /** The player closed a failure line. */
  function dismiss() {
    if (['failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported'].includes(state.status)) set({ status: 'ready' });
  }

  // Step progress moves the running label to the next actor; locks reported by the core land at once.
  if (typeof game.on === 'function') {
    offs.push(game.on('turn:step', () => {
      if (!running || !running.steps.length) return;
      running.index += 1;
      set({ status: 'running', actorLabel: labelOf(running.steps, running.index) });
    }));
    offs.push(game.on('turn:needs-attention', (row) => {
      if (LOCKS.has(row?.error) && !barrier) set({ status: 'locked', code: row.error });
    }));
  }

  refresh();

  function getRunLog() { return log.map((r) => ({ ...r })); }
  function getState() { return state; }
  function dispose() {
    live = false; stopTimer();
    for (const off of offs) { try { if (typeof off === 'function') off(); } catch { /* ignore */ } }
  }

  return freeze({ execute, reconcile, refresh, setInvalid, clearInvalid, dismiss, getRunLog, getState, dispose });
}
