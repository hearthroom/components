// How long the page spends on each role at night.
//
// The first night hides nobody: every seat is in, every potion is full. There the page follows the
// rules: a part ends when its answers are in, and stays long enough to be read.
//
// From the second night on the page plays every role on the board in order, for a time worked out
// from the board and from times the player has already seen, whatever the rules are doing. So neither
// the words nor the clock tells who is out, what the witch has left or whether the pack talked twice.
import { SLOW_S } from './waiting.mjs';

// A short answer took 16 s on average in two real twelve-seat matches (6 to 48 s, 2026-12-22).
export const CALL_MS = 16000;
const LEAST_MS = 6000, MOST_MS = 30000, STUCK_MS = 48000;
// Seats asked together: how much longer the last of n answers takes than one answer does.
const LAST_OF = [1, 1, 1.25, 1.4, 1.55], TOGETHER = 4;
// The default counts as one answer, so one odd answer does not set a whole night.
const PRIOR = 1;
// The pack talks once or twice.
const TALKS = 1.5;
// The planned night is this much longer than an average one: most nights the answers are in when the
// last part ends, and a night with everyone in waits for the page well under 15 s on average.
export const SPARE_MS = 6500;
const SWING = 0.12;
/** The least a part of the first night is on the page. */
export const SEEN_MS = 3500;
const lastOf = (n) => LAST_OF[Math.min(n, TOGETHER)] * Math.ceil(n / TOGETHER);

/** The time of one short answer in this match, from times the player has seen: { n, ms }, n seats
 *  asked together (votes, running for sheriff, the parts of the first night). */
export function paceOf(samples) {
  const one = samples.filter((x) => x.n).map((x) => Math.min(STUCK_MS, x.ms / lastOf(x.n)));
  return Math.round(Math.min(MOST_MS, Math.max(LEAST_MS, (one.reduce((a, b) => a + b, 0) + CALL_MS * PRIOR) / (one.length + PRIOR))));
}

/** The night's parts. wolves is how many the board was dealt, never how many are left; pack is how
 *  long their part of the first night took. own is the player's part, which lasts as they like. */
export function planNight({ order, wolves, pace, pack = 0, own = null, random }) {
  const talk = pace * lastOf(wolves) * TALKS, ms = (step) => (step !== 'wolves' ? pace : pack ? (Math.min(pack, 2 * talk) + talk) / 2 : talk);
  const more = 1 + SPARE_MS / Math.max(1, order.filter((step) => step !== own).reduce((sum, step) => sum + ms(step), 0));
  return order.map((step) => ({ step, ms: Math.round(ms(step) * more * (1 - SWING + 2 * SWING * random())) }));
}

/** The answers of n parts that nobody plays any more. When a night runs over its plan, dawn comes
 *  this much after the rules are done, as it would with those seats still in. */
export function absentMs(n, pace, random) {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.min(STUCK_MS, pace * Math.exp(0.9 * (random() + random() + random() - 1.5) - 0.1));
  return Math.round(sum);
}

/**
 * One night on the page. own is the step the player acts in tonight, or null; its part opens when
 * the rules reach it and closes when they leave it. follow: the first night. absent: see absentMs.
 * at is the part to begin with (a reload, which also says so with resumed).
 */
export function createNight({ plan, at = 0, own = null, now, follow = false, absent = 0, resumed = false }) {
  let since = now, open = false, over = false, slow = false, done = null, whole = !resumed;
  const names = plan.map((x) => x.step), took = [];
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
        } else if (follow) {
          if (engine < at + 1 || clock - since < SEEN_MS) break;
          if (whole) took.push({ step: names[at], ms: clock - since });
        } else if (!fast && clock - since < plan[at].ms) break;
        at++; since = clock; whole = true;
      }
      done = engine >= plan.length ? done ?? clock : null;
      over = at >= plan.length && done !== null && (fast || clock - done >= absent);
      // Past the first night, only where nobody is named: a named part lasts as planned. The
      // player's own is as long as they like. The pack may talk twice.
      const waits = follow ? !open : at >= plan.length || (names[at] === own && !open);
      slow = !over && waits && clock - since >= SLOW_S * 1000 * (follow && names[at] === 'wolves' ? 2 : 1);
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
    keep: () => ({ plan, at, absent }),
    /** How long the parts of the first night were on the page, the player's own left out. */
    took: () => took,
  };
}
