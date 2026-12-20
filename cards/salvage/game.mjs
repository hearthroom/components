import { cases, decoys, icons, translate, forLocale } from './cases.mjs';
export { cases };
export const daily = (now) => Math.floor((now + 28800000) / 86400000) % cases.length;
export const randomCase = (id, f) => (id + 1 + Math.floor(f * (cases.length - 1))) % cases.length;
export const angle = (ms) => 1.04 * Math.sin(ms / 630);
export const grade = (s) => s.rounds.at(-1)?.hitLevel;
export const LIMIT = 20000;
export const ROUNDS = 3;
export const REPAIRS = 1;

// Stable simulation space (400 x 340). Sample the line at 4 px intervals,
// including drift during descent. No sprite coordinates or wall clock in saves.
export function pool(s, ms) {
  const c = cases[s.id],
    prev = s.rounds.at(-1),
    level = grade(s);
  const t = (ms / 1000) * (level === 'miss' ? 1.2 : 1);
  const items = [];
  const put = (kind, name, x, y, r = 22) => {
    if (!s.bag.includes(name))
      items.push({
        kind,
        name,
        x,
        y,
        r,
        slot: items.length,
        icon: icons[s.id][c.surface.indexOf(name)] ?? kind,
      });
  };
  const names = c.surface.slice();
  if (level === 'miss') names.splice(0, 2, prev.name, c.surface[1 - prev.item]);
  for (const [i, x] of [65, 335, 103].entries()) {
    put('surface', names[i], x + 14 * Math.sin(t + i), [139, 135, 270][i] + 6 * Math.cos(1.7 * t + i));
  }
  if (level !== 'graze') put('cup', '吹牛獎盃', 253 + 8 * Math.cos(t), 211, 23);
  if (level === 'miss') {
    put('cup', '吹牛獎盃', 151, 140);
    put('cup', '吹牛獎盃', 240, 108);
  }
  if (level === 'graze') put('clue', prev.name, 200 + 94 * Math.sin(1.6 * t), 201, 25);
  if (level === 'direct') {
    put('shield', '鐵盾', 182 + 80 * Math.sin(2.1 * t), 154, 27);
    put('gold', prev.name, 182, 276, 26);
  }
  return items;
}
export function cast(s, ms, offset = s.offset ?? 0) {
  const a = angle(ms + offset),
    dx = Math.sin(a),
    dy = Math.cos(a);
  let hit,
    d = 28,
    x,
    y,
    reach;
  for (; d < 390; d += 4) {
    x = 200 + dx * d;
    y = 19 + dy * d;
    reach = ms + Math.round(d * 1.65);
    if (x < 10 || x > 390 || y > 318) break;
    hit = pool(s, reach).find((o) => Math.hypot(o.x - x, o.y - y) <= o.r + 6);
    if (hit) break;
  }
  const kind = hit?.kind ?? 'empty';
  return {
    ms,
    reach,
    x,
    y,
    kind,
    icon: hit?.icon ?? kind,
    slot: hit?.slot ?? -1,
    name: hit?.name ?? '',
    end: reach + (kind === 'cup' ? 3700 : Math.round(d * 1.9) + 130),
  };
}

export function choices(s) {
  const c = cases[s.id];
  return decoys[s.id].map((pair, i) => {
    const a = pair.slice();
    if (s.unlocked > i) a.splice((s.id + i + 1) % 3, 0, [c.place, c.act][i]);
    return a;
  });
}
// The longest line the hero says; past it the line is cut with an ellipsis.
export const LINE_MAX = 80;
/** A text cut to n characters, marked with an ellipsis when it was longer. */
export function fit(text, n) {
  const chars = Array.from(String(text ?? '').trim());
  return chars.length <= n ? chars.join('') : `${chars.slice(0, n - 1).join('')}…`;
}
// Dialogue is always a text node. Drop markup from new lines and older saves.
export function plainLine(line) {
  return line.replace(/<!--[\s\S]*?-->|<\/?[a-z](?:[^<>"']|"[^"]*"|'[^']*')*>/gi, '').trim();
}
export function inquiry(s, input, lang = 'zh-Hant') {
  const q = input?.question?.trim();
  if (s.phase !== 'ask' || !s.bag.includes(input.evidence) || !q || [...q].length > 50)
    throw Error('Invalid inquiry');
  return {
    dossier: s.id,
    round: s.rounds.length + 1,
    evidence: translate(lang, s.id, input.evidence),
    question: q,
    previous: s.rounds.map((r) => plainLine(r.line)),
    unlocked: s.unlocked,
  };
}
const schema = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const time = schema({ ms: { type: 'integer', minimum: 0, maximum: LIMIT } });
const command = (schema, validate, apply, sources = ['player']) => ({ schema, sources, validate, apply });
function finish(s) {
  if (!s.bag.length) s.bag.push(cases[s.id].surface[0]);
  s.phase = 'ask';
}
export const salvage = {
  id: 'salvage',
  saveVersion: 1,
  requires: ['contexts', 'saves'],
  initial(seed) {
    const [mode, id] = seed.split(':');
    if (!['daily', 'random'].includes(mode) || !cases[id]) throw Error('Invalid case');
    return { mode, id: Number(id), phase: 'pool', rounds: [], bag: [], ready: 0, unlocked: 0 };
  },
  commands: {
    cast: command(
      { ...time, properties: { ...time.properties, offset: { type: 'integer', minimum: 0, maximum: 4000 } } },
      (s, a) => (s.phase !== 'pool' || a.ms < s.ready || a.ms >= LIMIT ? 'hook unavailable' : null),
      (s, a) => {
        if (!s.ready) s.offset = a.offset ?? 0;
        const shot = cast(s, a.ms);
        s.ready = shot.end;
        if (['surface', 'gold', 'clue'].includes(shot.kind)) {
          s.bag.push(shot.name);
          if (shot.kind === 'gold') s.unlocked = 2;
          if (shot.kind === 'clue') s.unlocked = Math.min(2, s.unlocked + 1);
        }
        if (s.bag.length === 2 || s.ready >= LIMIT) finish(s);
        return [{ type: 'hook', shot }];
      },
    ),
    finish: command(
      time,
      (s, a) =>
        s.phase !== 'pool' || a.ms < s.ready || (!s.bag.length && a.ms < LIMIT) ? 'keep fishing' : null,
      (s) => {
        finish(s);
        return [{ type: 'question' }];
      },
    ),
    retort: command(
      schema({
        hitLevel: { type: 'string', enum: ['miss', 'graze', 'direct'] },
        item: { type: 'integer', minimum: 0, maximum: 1 },
        // No length cap: a long line is cut with an ellipsis (fit), never refused.
        line: { type: 'string', minLength: 1 },
      }),
      (s, a) => (s.phase !== 'ask' || !plainLine(a.line) ? 'not questioning' : null),
      (s, a) => {
        const c = cases[s.id],
          names = { miss: c.surface, graze: c.clue, direct: c.gold }[a.hitLevel];
        s.rounds.push({ ...a, line: fit(plainLine(a.line), LINE_MAX), name: names[a.item], bag: s.bag });
        s.phase = 'reply';
        return [{ type: 'judged' }];
      },
      ['model'],
    ),
    next: command(
      schema({}),
      (s) => (s.phase !== 'reply' ? 'no reply' : null),
      (s) => {
        s.bag = [];
        s.ready = 0;
        s.offset = 0;
        s.phase = s.rounds.length === ROUNDS ? 'solve' : 'pool';
        return [{ type: 'next' }];
      },
    ),
    // A failed model response is not a player's miss. No evidence or turn is consumed.
    noAnswer: command(
      schema({}),
      (s) => (s.phase === 'ask' ? null : 'no open question'),
      () => [],
      ['system'],
    ),
    closeCase: command(
      schema({}),
      (s) => (['pool', 'ask', 'reply'].includes(s.phase) ? null : 'case already closed'),
      (s) => {
        s.early = true;
        s.phase = 'report';
        return [{ type: 'report' }];
      },
    ),
    solve: command(
      schema({ place: { type: 'string' }, act: { type: 'string' } }),
      (s, a) => {
        const [p, b] = choices(s);
        return s.phase === 'solve' && p.includes(a.place) && b.includes(a.act) ? null : 'locked';
      },
      (s, a) => {
        const c = cases[s.id];
        s.pick = a;
        s.won = a.place === c.place && a.act === c.act;
        s.phase = 'report';
        return [{ type: 'report' }];
      },
    ),
  },
  steps: {
    question: {
      version: 1,
      channel: 'context',
      context: 'hero',
      tool: 'retort',
      purpose: 'question',
      replay: 'none',
      vars: inquiry,
      repair: REPAIRS,
      fallback: () => ({ name: 'noAnswer', args: {} }),
    },
  },
};

// A new round has no context call yet. Without a checkpoint the old report
// remains the latest recoverable state until the next paid question.
export async function begin(game, seed) {
  if (!game.save.startNew(seed)) return false;
  return (await game.save.checkpoint()).ok;
}

export function gameFor(lang) {
  const step = salvage.steps.question;
  return {
    ...salvage,
    steps: {
      question: { ...step, context: forLocale(lang).context, vars: (s, input) => inquiry(s, input, lang) },
    },
  };
}
