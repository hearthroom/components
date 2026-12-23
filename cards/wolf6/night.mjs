// How long the page spends on each role at night. The rules run ahead on their own; the page plays
// every role on the board in order, for a time worked out from the board and from public answers.
// So neither the words nor the clock tells who is out, what the witch has left, how many wolves
// are alive or whether the pack talked twice.
import { SLOW_S } from './waiting.mjs';

// A short answer took 16 s on average in two real twelve-seat matches (6 to 48 s, 2026-12-22).
export const CALL_MS = 16000;
const LEAST_MS = 6000, MOST_MS = 24000, SAMPLES = 5;
// Long enough to cover a night with everyone alive and one round of pack talk about four times in five.
const COVER = 1.25, SWING = 0.2;

/** Mean time of this match's public short answers (votes, running for sheriff), or the default. */
export function paceOf(samples) {
  if (samples.length < SAMPLES) return CALL_MS;
  return Math.round(Math.min(MOST_MS, Math.max(LEAST_MS, samples.reduce((a, b) => a + b, 0) / samples.length)));
}

/** The night's parts. wolves is how many the board was dealt, never how many are left. */
export function planNight({ order, wolves, pace, random }) {
  return order.map((step) => ({ step, ms: Math.round((step === 'wolves' ? wolves : 1) * pace * COVER * (1 - SWING + 2 * SWING * random())) }));
}

/**
 * One night on the page. own is the step the player acts in tonight, or null; its part opens when
 * the rules reach it and closes when they leave it. at is the part to begin with (a reload).
 */
export function createNight({ plan, at = 0, own = null, now }) {
  let since = now, open = false, over = false, slow = false;
  const names = plan.map((x) => x.step);
  return {
    /** engine: the index of the step the rules are on, or plan.length once their night is done.
     *  holding: the player is still reading their own result. Returns whether the view changed. */
    tick(clock, { engine, holding = false, fast = false }) {
      const was = `${at}|${open}|${over}|${slow}`;
      open = false;
      // An older save of the same night was opened: the clock had gone past the player's part, and
      // the rules are back at or before it.
      const mine = names.indexOf(own);
      if (mine >= 0 && at > mine && engine <= mine) { at = mine; since = clock; }
      while (at < plan.length) {
        if (names[at] === own) {
          if (engine < at) break;
          if (engine === at || holding) { open = true; break; }
        } else if (!fast && clock - since < plan[at].ms) break;
        at++; since = clock;
      }
      over = at >= plan.length && engine >= plan.length;
      // Only where nobody is named: a named part lasts as planned, and the player's own as they like.
      slow = !over && (at >= plan.length || (names[at] === own && !open)) && clock - since >= SLOW_S * 1000;
      return was !== `${at}|${open}|${over}|${slow}`;
    },
    /** step: the role whose part is playing, or null while the night just goes on.
     *  mine: it is the player's own part. over: dawn may come. order, at: the board's parts and how
     *  far the page has come. wait: why nobody is named, 'soon' before the player's own part or
     *  'dawn' after the last one. slow: that wait has been a long one. */
    view: () => {
      const step = at < plan.length && (names[at] !== own || open) ? names[at] : null;
      return { step, mine: open, over, order: names, at, wait: step ? null : at >= plan.length ? 'dawn' : 'soon', slow };
    },
    reached: (step) => names.indexOf(step) < at || (names[at] === step && (step !== own || open)),
    /** What to store so that a reload goes on from the same part. */
    keep: () => ({ plan, at }),
  };
}
