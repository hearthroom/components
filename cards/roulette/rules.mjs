// AI roulette: the rules core for the multi-model demo card.
// One human or AI per seat, two hearts each, a fully announced chamber. Every AI seat is
// its own context, so each seat can run a different model. The chamber order stays in the
// local state; seatVars() builds what one seat may see.
export const SEATS = ['s1', 's2', 's3', 's4'];
export const CONTEXT = { s1: 'bot_1', s2: 'bot_2', s3: 'bot_3', s4: 'bot_4' };
export const STEP = CONTEXT; // one step per seat, named after its context
export const RULES = { hearts: 2, firstLoad: [2, 4], laterLoads: [[3, 3], [2, 3]], quipMax: 30, recent: 8 };

const next = (s, from) => {
  const order = s.seats.map((x) => x.id);
  const i = order.indexOf(from);
  for (let k = 1; k <= order.length; k++) {
    const seat = s.seats[(i + k) % order.length];
    if (seat.hp > 0) return seat.id;
  }
  return from;
};
const seat = (s, id) => s.seats.find((x) => x.id === id);
const alive = (s) => s.seats.filter((x) => x.hp > 0);

function load(s, rng, events) {
  s.round++;
  const [live, blank] = s.round === 1 ? RULES.firstLoad : RULES.laterLoads[rng.int(RULES.laterLoads.length)];
  const shells = [...Array(live).fill(1), ...Array(blank).fill(0)];
  for (let i = shells.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [shells[i], shells[j]] = [shells[j], shells[i]];
  }
  s.chamber = shells;
  s.loaded = { live, blank };
  s.fired = { live: 0, blank: 0 };
  s.revealed = []; // shells shown this round, in order: 1 live, 0 blank
  events.push({ type: 'load', round: s.round, live, blank });
}

function finish(s, events) {
  const left = alive(s);
  if (left.length > 1) return false;
  s.phase = 'result';
  s.winner = left[0]?.id ?? null;
  for (const x of s.seats) if (x.hp > 0) x.lasted = s.round;
  events.push({ type: 'end', winner: s.winner });
  return true;
}

function fire(s, shooter, target, quip, rng, events) {
  // Odds before the shot: a blank on yourself at even odds or worse is a bold blank.
  const bold = (s.loaded.live - s.fired.live) * 2 >= s.chamber.length;
  const shell = s.chamber.shift();
  const live = shell === 1;
  s.fired[live ? 'live' : 'blank']++;
  s.revealed.push(shell);
  s.fireCount++;
  const me = seat(s, shooter);
  const self = target === shooter;
  if (self) {
    me.stats.selfShots++;
    if (!live) {
      me.stats.selfBlanks++;
      me.stats.selfStreak++;
      me.stats.bestSelfStreak = Math.max(me.stats.bestSelfStreak, me.stats.selfStreak);
      if (bold) me.stats.boldBlanks++;
    }
  } else {
    me.stats.shotsAtOthers++;
    if (live) me.stats.hitsOnOthers++;
  }
  if (quip) {
    // A line said on a live shot outranks one said on a blank.
    if (live || !me.quoteLive) Object.assign(me, { quote: quip, quoteLive: live, quoteAt: s.fireCount });
    me.lastQuip = quip;
    me.quipRound = s.round;
  }
  const hit = seat(s, target);
  if (live) {
    hit.hp--;
    if (hit.hp <= 0) {
      hit.lasted = s.round;
      hit.diedAfterQuip = hit.quipRound === s.round;
    }
  }
  s.shots.push({ by: shooter, at: target, live, quip: quip || '' });
  if (s.shots.length > RULES.recent) s.shots.shift();
  events.push({ type: 'shot', by: shooter, at: target, live, quip: quip || '' });
  if (self && !live && me.stats.selfStreak >= 2) events.push({ type: 'combo', by: shooter, streak: me.stats.selfStreak });
  if (finish(s, events)) return;
  // A blank on yourself keeps the turn; everything else passes it on, and ends the streak.
  if (!(self && !live) || me.hp <= 0) {
    me.stats.selfStreak = 0;
    s.current = next(s, shooter);
  }
  if (!s.chamber.length) load(s, rng, events);
}

function act(s, args, rng) {
  const events = [];
  const me = seat(s, s.current);
  const target = args.shootTarget === 'self' ? me.id : args.shootTarget;
  fire(s, me.id, target, fit(args.quip, RULES.quipMax), rng, events);
  return events;
}

// Why a move is not allowed right now, or null.
function illegal(s, args, kind) {
  if (s.phase !== 'turn') return 'Not in a match';
  const me = seat(s, s.current);
  if (me.kind !== kind) return kind === 'human' ? 'Not your turn' : 'Waiting for the player';
  const target = args.shootTarget === 'self' ? me.id : args.shootTarget;
  const hit = seat(s, target);
  if (!hit || hit.hp <= 0) return 'Pick a seat still in the game';
  return null;
}

/** The first legal move: shoot the next seat still in the game. */
export function safeMove(s) {
  return { shootTarget: next(s, s.current), quip: '' };
}

/** One result title per seat, first match wins; the copy names each key. */
export function matchTitles(s) {
  return Object.fromEntries(s.seats.map((x) => {
    const t = x.stats;
    const key = x.diedAfterQuip ? 'bigMouth'
      : t.bestSelfStreak >= 2 ? 'gambler'
        : t.boldBlanks >= 1 ? 'lucky'
          : t.hitsOnOthers >= 2 ? 'sharpshooter'
            : x.id === s.winner ? 'survivor'
              : t.selfShots === 0 ? 'cautious' : 'steady';
    return [x.id, key];
  }));
}

/** The line to show largest on the result: one said on a live shot first, then the latest. */
export function topQuote(s) {
  const said = s.seats.filter((x) => x.quote);
  if (!said.length) return null;
  const best = said.reduce((a, b) => ((b.quoteLive - a.quoteLive) || (b.quoteAt - a.quoteAt)) > 0 ? b : a);
  return { seat: best.id, text: best.quote };
}

/** What one AI seat may know: public table facts. Never the chamber order. */
export function seatVars(s, id, extra = {}) {
  const me = seat(s, id);
  const remaining = { live: s.loaded.live - s.fired.live, blank: s.loaded.blank - s.fired.blank };
  return {
    ...extra,
    you: id,
    round: s.round,
    hearts: Object.fromEntries(s.seats.map((x) => [x.id, x.hp])),
    alive: alive(s).map((x) => x.id),
    loaded: { ...s.loaded },
    fired: { ...s.fired },
    remaining,
    recent: s.shots.map((x) => ({ by: x.by, at: x.at, live: x.live, quip: x.quip })),
  };
}

// No length cap in the schema: a model's long quip is cut with an ellipsis (fit), never refused,
// since a refused call stops the table.
const quip = { type: 'string' };
/** A text cut to n characters, marked with an ellipsis when it was longer. */
export function fit(text, n) {
  const chars = Array.from(String(text ?? '').trim());
  return chars.length <= n ? chars.join('') : `${chars.slice(0, n - 1).join('')}…`;
}
const target = { enum: ['self', ...SEATS] };
const move = {
  type: 'object',
  additionalProperties: false,
  required: ['shootTarget', 'quip'],
  properties: { shootTarget: target, quip },
};

export const TOOL = {
  name: 'take_turn',
  description: 'Your turn: shootTarget is who stands under the balloon for this shot, self or a seat still in; quip is your line to the table.',
  schema: move,
};

// How each play style talks and decides, for the seat's model. The page passes one with the
// player's latest heckle and the table language as the step input.
export const STYLE_PLAY = {
  counter: 'You count rounds: you play the odds in remaining, never a hunch.',
  gambler: 'You love the risk: given a fair chance you stand under the balloon yourself for another turn.',
  bluffer: 'You talk big: every quip tries to rattle the next shooter.',
};

const steps = Object.fromEntries(SEATS.map((id) => [CONTEXT[id], {
  version: 1,
  channel: 'context',
  context: CONTEXT[id],
  tool: TOOL.name,
  purpose: 'One AI seat takes its turn',
  replay: 'none',
  vars: (s, input) => seatVars(s, id, input && typeof input === 'object' ? input : {}),
  fallback: (s) => (s.phase === 'turn' && s.current === id ? { name: 'take_turn', args: safeMove(s) } : null),
}]));

export const roulette = {
  id: 'ai-roulette',
  saveVersion: 1,
  initial: () => ({ phase: 'lobby', match: 0, round: 0, seats: [], current: null, chamber: [], loaded: { live: 0, blank: 0 },
    fired: { live: 0, blank: 0 }, revealed: [], fireCount: 0, shots: [], winner: null, spectating: false }),
  commands: {
    deal: {
      description: 'Seat the players and load the first round',
      sources: ['player'],
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['seats'],
        properties: {
          spectating: { type: 'boolean' },
          seats: {
            type: 'array',
            minItems: 2,
            maxItems: 4,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'kind'],
              properties: { id: { enum: SEATS }, kind: { enum: ['human', 'bot'] }, model: { type: 'string', maxLength: 80 }, persona: { type: 'string', maxLength: 40 } },
            },
          },
        },
      },
      validate(s, { seats }) {
        if (s.phase === 'turn') return 'A match is already running';
        if (new Set(seats.map((x) => x.id)).size !== seats.length) return 'Each seat once';
        if (seats.filter((x) => x.kind === 'human').length > 1) return 'One player at most';
        return null;
      },
      apply(s, { seats, spectating = false }, { rng }) {
        const events = [];
        s.phase = 'turn';
        s.match++;
        s.round = 0;
        s.shots = [];
        s.fireCount = 0;
        s.winner = null;
        s.spectating = spectating || !seats.some((x) => x.kind === 'human');
        s.seats = SEATS.filter((id) => seats.some((x) => x.id === id)).map((id) => {
          const x = seats.find((y) => y.id === id);
          return { id, kind: x.kind, model: x.model || '', persona: x.persona || '', hp: RULES.hearts, lasted: 0,
            quote: '', quoteLive: false, quoteAt: 0, lastQuip: '', quipRound: 0, diedAfterQuip: false,
            stats: { shotsAtOthers: 0, hitsOnOthers: 0, selfShots: 0, selfBlanks: 0, selfStreak: 0, bestSelfStreak: 0, boldBlanks: 0 } };
        });
        s.current = s.seats[0].id;
        events.push({ type: 'deal', match: s.match });
        load(s, rng, events);
        return events;
      },
    },
    // The AI seat's tool call. A fallback applies the same command with source system.
    take_turn: {
      description: 'One AI seat shoots',
      sources: ['model', 'system'],
      schema: move,
      validate: (s, args) => illegal(s, args, 'bot'),
      apply: (s, args, { rng }) => act(s, args, rng),
    },
    // The same move from the player's buttons.
    shoot: {
      description: 'The player shoots',
      sources: ['player'],
      schema: move,
      validate: (s, args) => illegal(s, args, 'human'),
      apply: (s, args, { rng }) => act(s, args, rng),
    },
    model: {
      description: 'Record the model name now shown for a seat',
      sources: ['player'],
      schema: { type: 'object', additionalProperties: false, required: ['id', 'model'], properties: { id: { enum: SEATS }, model: { type: 'string', maxLength: 80 } } },
      apply(s, { id, model }) {
        const x = seat(s, id);
        if (x) x.model = model;
        return [{ type: 'model' }];
      },
    },
    lobby: {
      description: 'Leave the match and go back to the lobby',
      sources: ['player'],
      schema: { type: 'object', additionalProperties: false },
      apply(s) {
        Object.assign(s, { phase: 'lobby', round: 0, current: null, chamber: [], revealed: [], shots: [], winner: null });
        return [{ type: 'lobby' }];
      },
    },
  },
  steps,
};
