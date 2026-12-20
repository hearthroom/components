import { dictionary, language, format } from './i18n.mjs';
export const rules = { repairs: 1, callsPerNight: 3, nights: 2, estimated: 115, secondSeconds: 20, seenPenalty: 2 };
export const actors = ['seer', 'cook', 'knight', 'clerk'];
export const tickMs = 250;
export const cup = 24;
const seats = ['you', ...actors];
const map = (keys, fn) => Object.fromEntries(keys.map((k) => [k, fn(k)]));
export const alive = (s) => actors.filter((id) => !s.out.includes(id));
export const moving = (s) => s.phase === 'hunt' || s.phase === 'dark';
export const x = (i) => i % 11;
export const y = (i) => Math.floor(i / 11);
export const tile = (a, b) => b * 11 + a;
const wall = (n) => n === 4 || n === 6;
const door = (n) => [2, 5, 8].includes(n);
export function floor(i) {
  return i >= 0 && i < 121 && !(wall(x(i)) && !door(y(i))) && !(wall(y(i)) && !door(x(i)));
}
export function room(i) {
  if (i === 60) return 'hall';
  if ([4, 5, 6].includes(x(i)) || [4, 5, 6].includes(y(i))) return 'corridor';
  return y(i) < 5 ? (x(i) < 5 ? 'study' : 'kitchen') : x(i) < 5 ? 'cellar' : 'garden';
}
function step(i, d) {
  const j = i + d;
  return floor(j) && Math.abs(x(j) - x(i)) <= 1 ? j : null;
}
export function route(from, to) {
  const queue = [[from]],
    seen = new Set([from]);
  for (const path of queue) {
    if (path.at(-1) === to) return path.slice(1);
    for (const d of [-11, 1, 11, -1]) {
      const j = step(path.at(-1), d);
      if (j !== null && !seen.has(j)) {
        seen.add(j);
        queue.push([...path, j]);
      }
    }
  }
  return [];
}
export function beam(i, d) {
  const cells = [i];
  while (cells.length < 5) {
    const j = step(cells.at(-1), d);
    if (j === null) break;
    cells.push(j);
  }
  return cells;
}
export const sight = (i, d, target) => beam(i, d).includes(target);
// Patrols turn at doors. Derive the cones and observations from precisely the same cells.
const loops = [
  [24, 0, 3, 2, 36, 33, 22],
  [30, 24, 57, 63],
  [90, 24, 27, 93],
  [96, 63, 57, 90],
];
const paths = loops.map((points) => points.flatMap((p, k) => route(p, points[(k + 1) % points.length])));
export function patrol(s, id) {
  const n = actors.indexOf(id),
    path = paths[n];
  const k = (Math.floor(s.clock / 3) + s.offset + [15, 1, 2, 3][n]) % path.length;
  const at = path[k],
    dir = path[(k + 1) % path.length] - at;
  return { at, dir, cells: beam(at, dir) };
}
const clamp = (n) => Math.max(0, Math.min(10, n));
const watchers = (s) => alive(s).filter((id) => patrol(s, id).cells.includes(s.at));
const elapsed = (s) => (s.round === 1 ? 30 : rules.secondSeconds) - s.left / 4;
const record = (s, id, what, owner = null) =>
  s.book[id].push({ round: s.round, sec: elapsed(s), room: room(s.at), what, owner });
export function evidence(s, id, index, locale) {
  const t = dictionary(locale);
  const e = s.book[id][index];
  const what = format(t.evidence[e.what], { name: t.names[e.owner], prop: t.props[e.owner] });
  return format(t.evidence.line, {
    name: t.names[id],
    round: e.round,
    sec: e.sec,
    room: t.rooms[e.room],
    what,
  });
}
function watch(s) {
  const now = watchers(s);
  for (const id of now) {
    if (s.lit.includes(id)) continue;
    if (!s.book[id].some((e) => e.round === s.round)) s.scores.you = clamp(s.scores.you + rules.seenPenalty);
    record(s, id, s.left === 120 ? 'sawTake' : 'lit');
  }
  s.lit = now;
}
function dark(s) {
  s.phase = 'dark';
  s.left = s.round === 1 ? 120 : rules.secondSeconds * 4;
  s.lit = [];
  s.path = [];
  watch(s);
}
function tick(s) {
  s.clock++;
  s.left--;
  if (s.path.length) s.at = s.path.shift();
  if (s.phase === 'hunt') {
    if (s.at === cup) dark(s);
    else if (!s.left) {
      s.phase = 'end';
      s.end = 'locked';
    }
  } else {
    watch(s);
    if (!s.left) {
      for (const id of alive(s)) {
        if (!s.book[id].some((e) => e.round === s.round)) {
          s.book[id].push({
            round: s.round,
            sec: elapsed(s),
            room: room(patrol(s, id).at),
            what: 'unseen',
          });
        }
      }
      s.phase = 'table';
      s.path = [];
    }
  }
  return [{ type: 'clock' }];
}
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const action = (fields, allowed, apply, sources = ['player']) => ({
  schema: object(fields),
  sources,
  validate: (s, a) => (allowed(s, a) ? null : 'Action unavailable'),
  apply(s, a, ctx) {
    apply(s, a, ctx);
    return [{ type: 'guild:action' }];
  },
});
const votes = object(map(seats, () => ({ type: 'integer', minimum: -2, maximum: 2 })));
// The longest line a witness says. The schema carries no cap: a longer line is cut with an
// ellipsis (fit), never refused, since a refused call stops the hearing.
export const LINE_MAX = 80;
/** A text cut to n characters, marked with an ellipsis when it was longer. */
export function fit(text, n) {
  const chars = Array.from(String(text ?? '').trim());
  return chars.length <= n ? chars.join('') : `${chars.slice(0, n - 1).join('')}…`;
}
const phrase = {
  line: { type: 'string', minLength: 1 },
  pick: { type: 'integer', minimum: 0 },
};
const seatsAt = (s, id) => (id === 'table' ? alive(s) : [id]);
const tool = (id) => (id === 'table' ? 'testify' : id + 'Reply');
const part = (args, id, who) => (id === 'table' ? args[who] : args);
function expel(s) {
  // Ties are announced before the player commits. The thief loses ties.
  const order = seats.filter((id) => !s.out.includes(id)).sort((a, b) => s.scores[b] - s.scores[a]);
  const loser = order[0];
  s.out.push(loser);
  if (loser === 'you' || s.round === rules.nights) {
    s.phase = 'end';
    s.end = loser === 'you' ? 'lost' : 'won';
  } else s.phase = 'interval';
}
function replyCommand(id) {
  const group = id === 'table';
  const schema = object({ ...(group ? map(actors, () => object(phrase)) : phrase), votes });
  return {
    schema,
    sources: ['model', 'system'],
    description: group
      ? '交回在席幹部的發言、目擊編號與全桌合計的懷疑變化。'
      : '交回你的回話、目擊編號與懷疑變化。',
    validate(s, a) {
      if (group ? s.phase !== 'table' : s.phase !== 'question' || s.out.includes(id))
        return 'Not this witness';
      for (const who of seatsAt(s, id)) {
        const { pick, line } = part(a, id, who);
        if (!line.trim() || s.book[who][pick]?.round !== s.round) return 'Invalid evidence';
      }
      return null;
    },
    apply(s, a) {
      const before = { ...s.scores };
      for (const who of seats) if (!s.out.includes(who)) s.scores[who] = clamp(before[who] + a.votes[who]);
      const lines = seatsAt(s, id).map((who) => { const p = part(a, id, who); return { who, ...p, line: fit(p.line, LINE_MAX) }; });
      s.minutes.push({ round: s.round, lines, changes: map(seats, (k) => s.scores[k] - before[k]) });
      s.phase = 'question';
      if (++s.calls % rules.callsPerNight === 0) expel(s);
      return [{ type: 'guild:heard' }];
    },
  };
}
const roles = ['table', ...actors];
export const guild = {
  id: 'guild-blackout',
  saveVersion: 1,
  requires: ['contexts', 'saves'],
  initial: () => ({
    phase: 'intro',
    round: 1,
    clock: 0,
    left: 240,
    at: 115,
    path: [],
    offset: 10,
    book: map(actors, () => []),
    lit: [],
    drops: [],
    scores: map(seats, () => 1),
    out: [],
    minutes: [],
    calls: 0,
    end: null,
  }),
  commands: {
    enter: action(
      {},
      (s) => s.phase === 'intro',
      (s, a, ctx) => {
        s.phase = 'hunt';
        s.offset = ctx.rng.int(18);
      },
    ),
    walk: action(
      { to: { type: 'integer', minimum: 0, maximum: 120 } },
      (s, a) => moving(s) && floor(a.to),
      (s, a) => {
        s.path = route(s.at, a.to);
      },
    ),
    tick: {
      schema: object({}),
      sources: ['system'],
      validate: (s) => (moving(s) ? null : 'Clock stopped'),
      apply: tick,
    },
    plant: action(
      { who: { type: 'string', enum: actors } },
      (s, a) => s.phase === 'dark' && !s.out.includes(a.who) && !s.drops.some((d) => d.round === s.round),
      (s, a) => {
        const seen = watchers(s);
        s.drops.push({ at: s.at, who: a.who, seen, round: s.round });
        if (seen.length) {
          for (const id of seen) record(s, id, 'sawPlant', a.who);
          s.scores.you = clamp(s.scores.you + rules.seenPenalty);
        } else {
          const value = s.at === cup ? 6 : room(s.at) === 'corridor' ? 3 : 5;
          s.scores[a.who] = clamp(s.scores[a.who] + value);
        }
      },
    ),
    // The receipt is retained by the core. No witness, vote or statement is invented.
    noStatement: action(
      {},
      (s) => s.phase === 'table' || s.phase === 'question',
      () => {},
      ['system'],
    ),
    leave: action(
      {},
      (s) => s.phase === 'table' || s.phase === 'question',
      (s) => {
        s.phase = 'end';
        s.end = 'left';
      },
    ),
    next: action(
      {},
      (s) => s.phase === 'interval',
      (s) => {
        s.round = 2;
        dark(s);
      },
    ),
    ...Object.fromEntries(roles.map((id) => [tool(id), replyCommand(id)])),
  },
  steps: map(roles, (id) => ({
    version: 1,
    channel: 'context',
    context: id,
    tool: tool(id),
    purpose: id,
    repair: rules.repairs,
    replay: 'none',
    vars: (s, input) => {
      const locale = language(input?.locale);
      const t = dictionary(locale);
      return {
        locale,
        round: s.round,
        lie: id === 'table' ? '' : input.lie,
        scores: s.scores,
        absent: s.out,
        clues: s.drops.map((d) => [d.round, t.rooms[room(d.at)], t.names[d.who], t.props[d.who]]),
        witnesses: map(seatsAt(s, id), (who) => ({
          voice: { name: t.names[who], trait: t.voices[who].trait, sample: t.voices[who].samples[0] },
          notes: s.book[who]
            .flatMap((e, i) => (e.round === s.round ? [[i, evidence(s, who, i, locale)]] : []))
            .slice(-5),
          memory: s.minutes.flatMap((m) => m.lines.filter((l) => l.who === who).map((l) => l.line)).slice(-3),
        })),
      };
    },
    fallback: () => ({ name: 'noStatement', args: {} }),
  })),
};
