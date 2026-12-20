import { messages } from './language.mjs';
export const outcomes = ['great', 'pass', 'miss', 'fumble'];
export const skills = ['might', 'voice', 'wit'];
export const pieces = ['wall', 'guard', 'merchant', 'fire', 'chest', 'bridge', 'tower', 'mist', 'hatch', 'boss'];

const weak = ['voice', 'wit', 'might', 'wit'];

const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const skill = { type: 'string', enum: skills };
// The longest line on a card. The schema carries no cap: a longer line is cut with an ellipsis
// (fit), never refused, since a refused call stops the scene.
export const LINE_MAX = 48;
/** A text cut to n characters, marked with an ellipsis when it was longer. */
export function fit(text, n) {
  const chars = Array.from(String(text ?? '').trim());
  return chars.length <= n ? chars.join('') : `${chars.slice(0, n - 1).join('')}…`;
}
const card = object({
  line: { type: 'string', minLength: 1 },
  block: { type: 'string', enum: pieces },
});
export const sealSchema = object({
  skill,
  difficulty: { type: 'integer', minimum: 8, maximum: 17 },
  ...Object.fromEntries(outcomes.map((name) => [name, card])),
});

export function verdict(face, bonus, difficulty, shield) {
  if (face === 20) return 'great';
  if (face === 1) return shield ? 'miss' : 'fumble';
  return face + bonus >= difficulty ? 'pass' : 'miss';
}

function initial() {
  const board = Array(25).fill('path');
  Object.assign(board, {
    0: 'tower',
    1: 'wall',
    2: 'guard',
    3: 'wall',
    4: 'chest',
    6: 'fire',
    8: 'merchant',
    10: 'mist',
    12: 'bridge',
    14: 'tower',
    16: 'chest',
    18: 'wall',
    19: 'fire',
    21: 'well',
    23: 'merchant',
  });
  return {
    board,
    pos: 22,
    hp: 3,
    act: 1,
    steps: 3,
    wins: 0,
    stickers: 1,
    sticker: null,
    shield: false,
    penalty: 0,
    scout: false,
    intel: false,
    hand: null,
    backup: null,
    last: null,
    report: [],
    over: null,
    phase: 'plan',
  };
}

export function distance(a, b) {
  return Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5));
}
export function walkable(s, to) {
  return s.phase === 'plan' && s.steps > 0 && distance(s.pos, to) === 1 && s.board[to] !== 'wall';
}

const move = {
  description: 'Move one square on the board.',
  sources: ['player'],
  schema: object({ to: { type: 'integer', minimum: 0, maximum: 24 } }),
  validate: (s, { to }) => (walkable(s, to) ? null : 'Blocked square'),
  apply(s, { to }) {
    const block = s.board[to];
    s.steps--;
    s.pos = to;
    if (block === 'fire') s.hp--;
    if (block === 'merchant') s.stickers++;
    if (block === 'chest') s.shield = true;
    if (block === 'tower') s.scout = true;
    if (block === 'mist') s.penalty = 2;
    if (block === 'hatch') s.pos = 7;
    if (block === 'bridge') s.steps = Math.min(3, s.steps + 2);
    if (['fire', 'merchant', 'chest', 'tower', 'mist', 'bridge', 'hatch'].includes(block))
      s.board[to] = block === 'bridge' ? 'wall' : 'path';
    if (!s.hp) {
      s.over = 'lost';
      s.phase = 'end';
    }
    return [{ type: 'moved', block }];
  },
};

const sticker = {
  description: 'Reserve one sticker for this check.',
  sources: ['player'],
  schema: object({ skill }),
  validate: (s) => (s.phase === 'plan' && s.stickers ? null : 'No sticker available'),
  apply(s, a) {
    s.sticker = s.sticker === a.skill ? null : a.skill;
    return [{ type: 'marked' }];
  },
};

const seal = {
  description: 'Prepare all four consequences before rolling.',
  sources: ['model', 'system'],
  schema: sealSchema,
  validate: (s, a) =>
    s.phase !== 'plan'
      ? 'Hand already dealt'
      : outcomes.some((k) => !a[k].line.trim())
        ? 'Give every card a spoken line.'
        : null,
  apply(s, a) {
    s.backup = null;
    s.hand = { ...a, ...Object.fromEntries(outcomes.map((k) => [k, { ...a[k], line: fit(a[k].line, LINE_MAX) }])) };
    if (s.sticker) s.stickers--;
    s.phase = 'throw';
    return [{ type: 'sealed' }];
  },
};

export function check(s) {
  const { skill, difficulty } = s.hand;
  const bonus = (s.sticker === skill ? 3 : 0) + (s.intel && weak[s.act - 1] === skill ? 2 : 0);
  return { bonus, difficulty: difficulty + s.penalty, skill };
}

const roll = {
  description: 'Throw the die once.',
  sources: ['player'],
  schema: object({}),
  validate: (s) => (s.phase === 'throw' ? null : 'No sealed hand'),
  apply(s, _, { rng }) {
    const face = 1 + rng.int(20);
    const { bonus, difficulty } = check(s);
    const outcome = verdict(face, bonus, difficulty, s.shield);
    const protectedRoll = face === 1 && s.shield;
    if (protectedRoll) s.shield = false;
    if (outcome === 'fumble') s.hp--;
    const success = ['great', 'pass'].includes(outcome);
    if (success) s.wins++;
    if (outcome === 'great') s.stickers++;
    // The host chooses a piece. Only the board rules choose which cells change.
    const cell = [7, 12, 17, 2].find((i) => i !== s.pos);
    if (success) {
      const target = s.board.findIndex((b) => b === 'guard' || b === 'wall');
      if (target !== -1) s.board[target] = 'path';
    }
    s.board[cell] = s.hand[outcome].block;
    const rescue = s.act === 3 && s.pos >= 15;
    if (rescue) s.board[s.pos] = 'hatch';
    s.report.push({ act: s.act, face, outcome });
    s.last = { face, outcome, hand: s.hand, cell, bonus, difficulty, protectedRoll, rescue };
    s.hand = null;
    if (!s.hp || s.act === 4) s.over = s.hp && s.wins >= 2 ? 'won' : 'lost';
    s.phase = 'reveal';
    return [{ type: 'landed', face }];
  },
};
const retire = {
  description: 'End play locally with a record of completed rolls.',
  sources: ['player'],
  schema: object({}),
  validate: (s) => (s.over ? 'Already over' : null),
  apply(s) {
    s.phase = 'report';
    s.over = 'retired';
    return [{ type: 'retired' }];
  },
};
const next = {
  description: 'Open the next scene.',
  sources: ['player'],
  schema: object({}),
  validate: (s) => (s.phase === 'reveal' && !s.over ? null : 'Cannot advance'),
  apply(s) {
    if (s.last.rescue) {
      s.board[s.pos] = 'path';
      s.pos = 7;
    }
    s.act++;
    s.steps = 3;
    s.sticker = null;
    s.intel = s.scout;
    s.scout = false;
    s.penalty = 0;
    s.phase = 'plan';
    if (s.act === 4) s.board[2] = 'boss';
    return [{ type: 'opened' }];
  },
};

export const weakness = (s) => (s.intel ? weak[s.act - 1] : null);
// No die is rolled and no resource is spent for an invalid hand.
const backup = {
  description: 'Pause on a local host line without resolving this act.',
  sources: ['system'],
  schema: object({ language: { type: 'string', enum: Object.keys(messages) } }),
  validate: (s) => (s.phase === 'plan' ? null : 'Hand already dealt'),
  apply(s, { language }) {
    s.backup = language;
    return [{ type: 'invalid' }];
  },
};
export function definition(language) {
  const scenes = messages[language].card.scenes;
  return {
    id: 'trpg',
    saveVersion: 1,
    requires: ['contexts', 'saves'],
    initial,
    commands: { move, sticker, seal, roll, next, retire, backup },
    steps: {
      declare: {
        version: 1,
        channel: 'context',
        context: 'host',
        tool: 'seal',
        purpose: 'declare',
        repair: 1,
        vars(s, action) {
          if (s.phase !== 'plan' || typeof action !== 'string' || !action.trim() || action.length > 60)
            throw new Error('Invalid declaration');
          return {
            action: action.trim(),
            language,
            scene: scenes[s.act - 1],
            at: s.board[s.pos],
            previous: s.last ? s.last.hand[s.last.outcome].line : '',
            weakness: weakness(s) || '',
          };
        },
        fallback: () => ({ name: 'backup', args: { language } }),
      },
    },
  };
}
export const trpg = definition('zh-Hant');
