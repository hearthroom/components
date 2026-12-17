// AI roulette: the rules core for the multi-model demo card.
// One human or AI per seat, two hearts each, a fully announced chamber. Every AI seat is
// its own context, so each seat can run a different model. The chamber order and a
// magnifier peek stay in the local state; seatVars() builds what one seat may see.
export const SEATS = ['s1', 's2', 's3', 's4'];
export const CONTEXT = { s1: 'bot_1', s2: 'bot_2', s3: 'bot_3', s4: 'bot_4' };
export const STEP = CONTEXT; // one step per seat, named after its context
export const ITEMS = ['magnifier', 'eject'];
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
  s.peek = null;
  const dealt = {};
  if (s.round >= 2) {
    for (const x of alive(s)) {
      if (x.item) continue;
      x.item = ITEMS[rng.int(ITEMS.length)];
      dealt[x.id] = x.item;
    }
  }
  events.push({ type: 'load', round: s.round, live, blank, dealt });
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
  const shell = s.chamber.shift();
  const live = shell === 1;
  s.fired[live ? 'live' : 'blank']++;
  s.peek = null;
  const me = seat(s, shooter);
  const self = target === shooter;
  if (self) {
    me.stats.selfShots++;
    if (!live) me.stats.selfBlanks++;
  } else {
    me.stats.shotsAtOthers++;
    if (live) me.stats.hitsOnOthers++;
  }
  if (quip) {
    if (live || !me.quote) me.quote = quip;
    me.lastQuip = quip;
  }
  const hit = seat(s, target);
  if (live) {
    hit.hp--;
    if (hit.hp <= 0) hit.lasted = s.round;
  }
  s.shots.push({ by: shooter, at: target, live, quip: quip || '' });
  if (s.shots.length > RULES.recent) s.shots.shift();
  events.push({ type: 'shot', by: shooter, at: target, live, quip: quip || '' });
  if (finish(s, events)) return;
  // A blank on yourself keeps the turn; everything else passes it on.
  if (!(self && !live) || me.hp <= 0) s.current = next(s, shooter);
  if (!s.chamber.length) load(s, rng, events);
}

function act(s, args, rng) {
  const events = [];
  const me = seat(s, s.current);
  const target = args.shootTarget === 'self' ? me.id : args.shootTarget;
  if (args.useItem === 'magnifier') {
    me.item = null;
    s.peek = { seat: me.id, live: s.chamber[0] === 1 };
    events.push({ type: 'item', by: me.id, item: 'magnifier' });
    return events; // the same seat decides again, now knowing this shell
  }
  if (args.useItem === 'eject') {
    me.item = null;
    const live = s.chamber.shift() === 1;
    s.fired[live ? 'live' : 'blank']++;
    s.peek = null;
    events.push({ type: 'item', by: me.id, item: 'eject', live });
    if (!s.chamber.length) load(s, rng, events);
  }
  fire(s, me.id, target, (args.quip || '').slice(0, RULES.quipMax), rng, events);
  return events;
}

// Why a move is not allowed right now, or null.
function illegal(s, args, kind) {
  if (s.phase !== 'turn') return 'Not in a match';
  const me = seat(s, s.current);
  if (me.kind !== kind) return kind === 'human' ? 'Not your turn' : 'Waiting for the player';
  if (args.useItem !== 'none' && me.item !== args.useItem) return 'You do not hold that item';
  if (args.useItem === 'magnifier') return s.peek ? 'Already looked at this shell' : null;
  const target = args.shootTarget === 'self' ? me.id : args.shootTarget;
  const hit = seat(s, target);
  if (!hit || hit.hp <= 0) return 'Pick a seat still in the game';
  return null;
}

/** The first legal move with no item: shoot the next seat still in the game. */
export function safeMove(s) {
  return { useItem: 'none', shootTarget: next(s, s.current), quip: '' };
}

/** What one AI seat may know: public table facts plus its own item and peek. Never the chamber order. */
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
    item: me.item ?? 'none',
    ...(s.peek?.seat === id ? { peeked: s.peek.live ? 'live' : 'blank' } : {}),
    recent: s.shots.map((x) => ({ by: x.by, at: x.at, live: x.live, quip: x.quip })),
  };
}

const quip = { type: 'string', maxLength: 60 };
const target = { enum: ['self', ...SEATS] };
const move = {
  type: 'object',
  additionalProperties: false,
  required: ['useItem', 'shootTarget', 'quip'],
  properties: { useItem: { enum: ['none', ...ITEMS] }, shootTarget: target, quip },
};

export const TOOL = {
  name: 'take_turn',
  description: 'Take your turn. Optionally use the item you hold, then pick who to shoot. A blank on yourself gives you another turn. If you use the magnifier you will be asked again with the result, so shootTarget is ignored that time.',
  schema: move,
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
    fired: { live: 0, blank: 0 }, peek: null, shots: [], winner: null, spectating: false }),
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
        s.winner = null;
        s.spectating = spectating || !seats.some((x) => x.kind === 'human');
        s.seats = SEATS.filter((id) => seats.some((x) => x.id === id)).map((id) => {
          const x = seats.find((y) => y.id === id);
          return { id, kind: x.kind, model: x.model || '', persona: x.persona || '', hp: RULES.hearts, item: null, lasted: 0,
            quote: '', lastQuip: '', stats: { shotsAtOthers: 0, hitsOnOthers: 0, selfShots: 0, selfBlanks: 0 } };
        });
        s.current = s.seats[0].id;
        events.push({ type: 'deal', match: s.match });
        load(s, rng, events);
        return events;
      },
    },
    // The AI seat's tool call. A fallback applies the same command with source system.
    take_turn: {
      description: 'One AI seat uses an item or shoots',
      sources: ['model', 'system'],
      schema: move,
      validate: (s, args) => illegal(s, args, 'bot'),
      apply: (s, args, { rng }) => act(s, args, rng),
    },
    // The same move from the player's buttons.
    shoot: {
      description: 'The player uses an item or shoots',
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
        Object.assign(s, { phase: 'lobby', round: 0, current: null, chamber: [], peek: null, shots: [], winner: null });
        return [{ type: 'lobby' }];
      },
    },
  },
  steps,
};
