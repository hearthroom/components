// The one bar that says what is wrong or slow: what happened, whether credits were charged, what
// to press. Built from the turn component's status; the page draws it. At night it never says
// which seat, what it was doing or how often it failed.

/** Trouble that has a cause to tell: what failed is not the seat's answer. */
export const WHY = ['signed_out', 'charge_cap', 'conversations_full', 'context_full', 'context_unavailable', 'conflict', 'conversation_changed', 'saves_missing', 'contexts_missing', 'save_write', 'unsaved_progress', 'ai_moderated', 'card_updated', 'card_error', 'slot_busy', 'slot_unreadable'];

/**
 * @param {object} x
 *   turn: turnUx.getState(), seat: the failed or awaited seat's number (0 unknown), night,
 *   secret: the step may not be named by day either, speech: the seat was asked to speak,
 *   paused: the player's stop holds, waited: seconds an AI seat has been awaited, sent: a call is
 *   on its way, idle: seconds nothing moved with no call on its way, saveFull, switched, resume,
 *   line: the seat was switched off a line out of service that other seats use too; { model } is
 *   what it was switched to, '' for the chat's own
 *   unsaved: the last turn counts and is not saved yet: { full, text, again, saving } in the
 *   component's words. It holds nothing, so any trouble that does is told first.
 *   out: the player watches, checking: a check is running, checked: it came back with nothing,
 *   why: the component's sentence for trouble of its own kind (WHY)
 * @returns null or { info, title, body, more, code, main, side, own, act }
 *   main / side: [action, text key], or [action, '', the component's own word, disabled]; own: the bar carries its own button even beside a page's
 */
export function statusOf(x, w) {
  const { turn, night, out } = x;
  // A seat asked for its shot is as secret by day as the night is: naming it would name the hunter.
  const hush = night || x.secret;
  const no = x.seat ? w('common.seatNo', { n: x.seat }) : '';
  const RETRY = ['retry', 'error.retry'], CHECK = ['check', 'error.check'], MODEL = ['model', 'error.switchModel'], RESUME = ['resume', 'error.resume'];
  const WATCHING = { retry: 'error.spectator.retry', check: 'error.spectator.check', model: 'error.spectator.switch', resume: 'error.spectator.resume' };
  const watching = (main) => (out && WATCHING[main?.[0]] ? w(WATCHING[main[0]]) : '');
  const row = (o) => ({ info: false, own: false, main: null, side: null, more: '', code: '', ...o, lead: watching(o.main) });
  const code = turn.error?.code ?? '';
  const st = turn.status;
  // The component gives no charge word when nothing was charged for certain (a refusal), and none
  // while a call is still to be confirmed.
  const charge = turn.charge ?? (st === 'needs_reconcile' ? 'unknown' : 'none');

  if (turn.stopping) return row({ title: w('status.stopping.title'), body: w('status.stopping.body'), stopping: true });
  if (x.saveFull) return row({ own: true, title: w('status.savefull.title'), body: w('status.savefull.body'), main: ['saves', 'error.viewSaves'], code });
  if (x.checking) return row({ info: true, title: night ? w('status.nchecking.title') : no ? w('status.checking.title', { seat: no }) : w('status.checkingStep.title'), body: w('status.checking.body') });
  // The seat that stopped has its new model; the others on the line that failed are asked about.
  if (x.line) return row({ title: x.line.model ? w('line.title', { model: x.line.model }) : w('line.titleFollow'), body: w('line.body'), main: ['lineall', 'line.all'], side: ['lineone', 'line.one'] });
  if (x.paused) {
    if (night) return row({ title: w('status.nstopped.title'), body: w('status.nstopped.body'), main: RESUME, side: MODEL, stopped: true });
    return row({ title: w('status.stopped.title'), body: w({ some: 'error.charge.someResume', unknown: 'error.charge.maybeResume' }[charge] ?? 'error.charge.noneResume'),
      more: w('status.stopped.more'), main: RESUME, side: MODEL, stopped: true });
  }
  const pay = w({ some: 'error.charge.someResend', unknown: 'error.charge.maybeResend' }[charge] ?? 'error.charge.nonePay');
  const failed = ['failed_uncharged', 'failed_charged', 'insufficient', 'tool_unsupported', 'needs_reconcile'].includes(st);
  if (st === 'rate_limited') return row({ title: w('status.rate.title', { seat: night || !no ? w('night.label') : no, n: turn.retryAfterSec ?? 15 }), body: w('error.charge.noneAuto'), wait: true, code });
  // Trouble a plain retry does not mend (signed out, a chat switched, a record too long to read):
  // the component's own sentence says what it is. It names no seat, so the night may show it too.
  if (failed && x.why) {
    const key = turn.error?.key, model = turn.canSwitchModel && ['context_full', 'ai_moderated', 'context_unavailable'].includes(key) ? MODEL : null, retry = turn.canRetry ? RETRY : null;
    const fromSave = key === 'unsaved_progress' ? ['fromsave', 'error.fromSave'] : null, first = fromSave ?? model ?? retry;
    const charge = night ? '' : turn.charge === 'none' ? w(retry ? 'error.charge.noneRetry' : 'error.charge.none') : retry ? w(turn.charge === 'some' ? 'error.charge.someResend' : 'error.charge.maybeResend') : '';
    return row({ title: w(night ? 'status.nerror.title' : 'status.hidden.title'), body: [x.why, charge].filter(Boolean).join(' '), main: first, side: first === retry ? null : retry, code });
  }
  if (failed && hush) {
    const title = w(night ? 'status.nerror.title' : 'status.hidden.title'), more = w(night ? 'status.night.noSeat' : 'status.hidden.more');
    if (st === 'insufficient') return row({ title, body: pay, main: RETRY, side: MODEL, code });
    if (st === 'tool_unsupported') return row({ title, body: w('error.charge.noneSwitch'), main: MODEL, code });
    if (st === 'needs_reconcile' || (turn.canRecheck && !turn.canRetry)) return row({ title, body: w('status.nerror.body'), main: CHECK, code, more });
    return row({ title: night && x.checked ? w('status.nretry.title') : title, body: turn.charge === 'none' ? w('error.charge.noneRetry') : w('status.nretry.body'),
      main: turn.canRetry ? RETRY : MODEL, side: turn.canRetry ? MODEL : null, code, more: night && x.checked ? w('status.nretry.more') : more });
  }
  if (failed) {
    const seat = no || w('common.you');
    // The step may have no seat left to answer: only its result is still to be written.
    if (!no && (st === 'needs_reconcile' || (turn.canRecheck && !turn.canRetry))) return row({ title: w('status.unsureStep.title'), body: w('error.charge.maybeCheck'), main: CHECK, code });
    if (st === 'needs_reconcile' || (turn.canRecheck && !turn.canRetry)) return row({ title: w('status.unconfirmed.title', { seat }), body: w('error.charge.maybeCheck'), main: CHECK, code, more: w('status.unconfirmed.more', { seat }) });
    if (st === 'insufficient') return row({ title: w('status.nocredits.title', { seat }), body: pay, main: RETRY, side: MODEL, code, more: w('status.nocredits.more', { seat }) });
    if (st === 'tool_unsupported') return row({ title: w('status.tool.title', { seat }), body: w('error.charge.noneSwitch'), main: turn.canRetry ? RETRY : MODEL, side: turn.canRetry ? MODEL : null, code });
    const free = turn.charge === 'none';
    const body = w(free ? 'error.charge.noneRetry' : turn.charge === 'some' ? 'error.charge.someResend' : 'error.charge.maybeResend');
    if (turn.failedStops >= 2) return row({ title: w(x.speech ? 'status.failed2.title' : 'status.step2.title', { seat }), body, main: MODEL, side: turn.canRetry ? RETRY : null, code, more: w('status.failed2.more', { seat }) });
    const bad = turn.error?.key === 'ai_bad_action';
    return row({ title: w(x.speech ? (bad ? 'status.bad.title' : 'status.failed.title') : bad ? 'status.stepBad.title' : 'status.step.title', { seat }), body, main: turn.canRetry ? RETRY : MODEL, side: turn.canRetry ? MODEL : null, code,
      more: bad ? w('status.bad.more') : free ? w('status.failed.moreFree') : w('status.failed.more', { seat }) });
  }
  // Before the slow and the switched notices: closing the page now would lose the turn.
  if (x.unsaved) {
    const again = ['saveagain', '', x.unsaved.again, x.unsaved.saving];
    return row({ info: true, own: true, title: x.unsaved.text, body: '', main: x.unsaved.full ? ['saves', 'error.viewSaves'] : again, side: x.unsaved.full ? again : null });
  }
  if (x.idle > 60) return row({ title: w('status.stuck.title'), body: w('status.stuck.body'), code: 'WF-STALLED' });
  if (x.reconnect) return row({ info: true, title: w('status.reconnect.title'), body: w('status.reconnect.body') });
  // Only while that seat is still the one answering: the table may be past it within the 8 seconds.
  if (x.switched && (night || !x.seat || x.switched === true || x.switched === x.seat)) return row({ info: true, own: true, title: night || !no ? w('status.nswitched.title') : w('status.switched.title', { seat: no }), body: w(night || !no ? 'status.nswitched.body' : 'status.switched.body'), main: ['clear', 'common.gotIt'] });
  // The night's length says who is at work, so a slow night says nothing.
  if (!night && no && x.waited >= 120) return row({ info: true, title: w('status.slow2.title', { seat: no }), body: w('status.slow2.body'), code: 'WF-WAITING' });
  if (!night && no && x.waited >= 45) return row({ info: true, title: w('status.slow.title', { seat: no }), body: w('status.slow.body') });
  if (x.saveLow) return row({ info: true, own: true, title: w('status.savelow.title'), body: w('status.savelow.body'), main: ['saves', 'error.viewSaves'], side: ['roomok', 'status.savelow.later'] });
  if (x.resume) return row({ info: true, own: true, title: w('status.resume.title', { day: x.resume.day, seat: w('common.seatNo', { n: x.resume.seat }) }),
    body: x.resume.top ? w('status.resume.body', { seat: w('common.seatNo', { n: x.resume.top[0] }), n: x.resume.top[1].length }) : '', main: ['clear', 'common.gotIt'] });
  return null;
}
/** Whether the bar holds the match: its button takes the place of the page's Next. */
export const holds = (b) => Boolean(b) && !b.info && !b.own;
