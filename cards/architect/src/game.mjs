import { start, slide, compile, orient, choose, actions, rooms } from './room.mjs';

import messages from './messages.json' with { type: 'json' };
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const str = (maxLength) => ({ type: 'string', minLength: 1, maxLength });
// What the model writes carries no length cap in the tool: a refused call stops the room. A long
// line or sign is cut with an ellipsis (fit); a layout past BLOCKS_MAX is malformed, so the room
// falls back to its own layout, as it does for any layout that does not compile.
const text = { type: 'string', minLength: 1 };
export const LIMITS = { line: 90, sign: 14, blocks: 320 };
/** A text cut to n characters, marked with an ellipsis when it was longer. */
export function fit(value, n) {
  const chars = Array.from(String(value ?? '').trim());
  return chars.length <= n ? chars.join('') : `${chars.slice(0, n - 1).join('')}…`;
}
const fitted = (a) => ({
  ...a,
  line: fit(a.line, LIMITS.line),
  ...('sign' in a ? { sign: fit(a.sign, LIMITS.sign) } : {}),
  ...('blocks' in a && Array.from(a.blocks).length > LIMITS.blocks ? { blocks: '' } : {}),
});
const options = (...values) => ({ type: 'string', enum: values });
export const verdicts = { kept: '說到做到', miss: '當場打臉', twist: '鑽了字眼', none: '未判定' };
export const guesses = {
  coin: '你會撿金幣',
  turns: '你會翻超過三次',
  quick: '你會在十秒內砸中擴音器',
  rescue: '你會向我求救',
};
export const presets = ['我不碰金幣', '我三次以內就能過', '我不撞你的擴音器'];
export const reportSchema = object({ verdict: options('kept', 'miss', 'twist'), line: text });
export const judgeSchema = object({
  ...reportSchema.properties,
  sign: text,
  bet: options(...Object.keys(guesses)),
  blocks: text,
  obey: options('floor', 'plans'),
  defy: options('chandelier', 'dungeon'),
  chaos: options('waiting', 'exit'),
});
export function defaults(i) {
  if (i === 3) return { verdict: 'twist', line: '四扇門都被你翻過去了。我只好把地基釘上天花板。' };
  return {
    verdict: 'twist',
    line: '好吧，下一間的地板我可沒保證在下面。',
    sign: '請勿搬動地板',
    bet: ['turns', 'coin', 'rescue'][i],
    blocks: rooms[i + 1],
    obey: '你果然照我的圖走。',
    defy: '慢著，誰教你從這面走的？',
    chaos: '我手上的圖紙都轉暈了！',
  };
}
function enter(index, blocks, promise, content, history, extra = {}) {
  return {
    phase: 'play',
    index,
    blocks,
    board: start(compile(blocks)),
    basis: [1, 2, 3],
    history,
    promise,
    next: '',
    line: content.line,
    sign: content.sign,
    seal: { kind: content.bet, opened: false },
    reactions: { obey: content.obey, defy: content.defy, chaos: content.chaos },
    stats: { turns: 0, degrees: 0, ms: 0, hitAt: null, rescue: false, trail: [] },
    idle: false,
    replaced: false,
    ...extra,
  };
}
function initial() {
  return enter(
    0,
    rooms[0],
    '我不踩開關也能出去',
    {
      line: '看見那堵高牆了嗎？乖乖繞到左邊，踩下開關再來找我。',
      sign: '此面朝上 ↑',
      bet: 'quick',
      obey: '瞧吧，開關就在那裡。',
      defy: '誰准你把整座地下城拿起來倒著搖的？！',
      chaos: '停！我的吊燈要吐了。',
    },
    [],
  );
}
function checkSeal(s) {
  const { board: b, stats: t, seal: p } = s;
  const hit = {
    coin: b.coin,
    turns: t.turns > 3,
    quick: t.hitAt !== null && t.hitAt <= 10000,
    rescue: t.rescue,
  };
  if (hit[p.kind]) p.opened = true;
}
export function summary(s) {
  const { turns, degrees, hitAt, rescue, trail } = s.stats;
  return {
    room: s.index + 1,
    promise: s.promise,
    turns,
    degrees,
    hitAt,
    rescue,
    trail,
    coin: s.board.coin,
    plate: s.board.plate,
    spikes: s.board.spikes,
    bet: s.seal.kind,
    correct: s.seal.opened,
  };
}
export function tally(rows) {
  let player = 0,
    architect = 0,
    degrees = 0,
    hits = 0,
    penalty = 0;
  for (const r of rows) {
    if (r.correct) architect++;
    else player++;
    if (r.verdict === 'kept') player++;
    else if (r.verdict === 'miss') architect++;
    degrees += r.degrees;
    hits += Number(r.hitAt !== null);
    penalty += r.spikes;
  }
  return { player: Math.max(0, player - penalty), architect, degrees, hits, penalty };
}
export function promiseStatus(s) {
  const status = (broken, intactKey, brokenKey) => ({
    key: broken ? brokenKey : intactKey,
    broken,
  });
  if (s.index === 0) return status(s.board.plate, 'switchNo', 'switchYes');
  const i = Object.values(messages)
    .find((m) => m.presets.includes(s.promise))
    ?.presets.indexOf(s.promise);
  if (i === 0) return status(s.board.coin, 'coinNo', 'coinYes');
  if (i === 1) return status(s.stats.turns > 3, 'turnsIn', 'turnsOver');
  if (i === 2) return status(s.board.hit, 'megaNo', 'megaYes');
  return null;
}
function knownVerdict(s, verdict) {
  if (s.stats.rescue) return 'miss';
  const fact = promiseStatus(s);
  return fact ? (fact.broken ? 'miss' : 'kept') : verdict;
}
function settle(s, a, offline = false, local = false) {
  const noAnswer = offline && !local;
  const verdict = noAnswer ? 'none' : knownVerdict(s, local ? 'none' : a.verdict);
  const record = { ...summary(s), verdict };
  if (noAnswer) record.noAnswer = true;
  delete record.trail;
  const history = [...s.history, record];
  if (s.index === 3 || local) {
    s.local = local;
    s.phase = 'report';
    s.history = history;
    s.line = a.line;
    s.offline = offline;
    return [{ type: 'completed' }];
  }
  const index = s.index + 1,
    wild = s.stats.turns >= 20;
  const layout = wild ? { blocks: rooms[4], replaced: false } : choose(a.blocks, index);
  const content = { ...a, sign: wild ? '禁止連續搖晃' : a.sign, bet: s.stats.rescue ? 'rescue' : a.bet };
  Object.assign(
    s,
    enter(index, layout.blocks, s.next, content, history, { replaced: layout.replaced, offline }),
  );
  return [{ type: 'entered' }];
}
const play = (s) => (s.phase !== 'play' ? 'Room already finished' : null);
const empty = object({});
function player(schema, validate, apply) {
  return { description: 'Local room action', sources: ['player'], schema, validate, apply };
}
const ready = (s) => s.phase === 'door';
function intervention(final) {
  return {
    description: final
      ? 'Write the final inspection.'
      : 'Judge the previous promise and arrange the next room.',
    sources: ['model'],
    // The tool now offers only cues. V1 replays can still contain full sentences.
    schema: final ? reportSchema : object({
      ...judgeSchema.properties, obey: str(48), defy: str(48), chaos: str(48), confirmed: str(50),
    }),
    validate: (s, a) =>
      !ready(s) || final !== (s.index === 3)
        ? 'Wrong door'
        : Object.entries(a)
              .filter(([k]) => k !== 'confirmed')
              .map(([, v]) => v)
              .some((x) => !x.trim() || /[\u0000-\u001f]/.test(x))
          ? 'Use short, non-empty lines'
          : null,
    apply: (s, a) => {
      s.next = a.confirmed || '';
      return settle(s, fitted(a));
    },
  };
}
function step(final) {
  return {
    version: 1,
    channel: 'context',
    replay: 'none',
    context: 'architect',
    purpose: 'inspection',
    repair: 1,
    tool: final ? 'inspect' : 'judge',
    vars: (s, input) => ({
      record: summary(s),
      next: input.next || '',
      history: s.history,
      locale: input.locale,
      final,
    }),
    fallback: (s, input) => ({ name: 'substitute', args: { confirmed: input.next || '' } }),
  };
}
export const architect = {
  id: 'inverted-rooms',
  saveVersion: 1,
  requires: ['contexts'],
  initial,
  commands: {
    tilt: player(
      object({ action: options(...actions), dt: { type: 'integer', minimum: 0, maximum: 3600000 } }),
      play,
      (s, a) => {
        const t = s.stats,
          before = s.board,
          paths = { hero: [], box: [], speaker: [] };
        s.basis = orient(s.basis, a.action);
        const d = -s.basis[1];
        s.board = slide(compile(s.blocks), before, d, paths);
        t.turns++;
        t.ms += a.dt;
        t.degrees += a.action === 'flip' ? 180 : 90;
        t.trail.push(d);
        if (t.trail.length > 32) t.trail.shift();
        if (!before.hit && s.board.hit) t.hitAt = t.ms;
        s.idle = false;
        if (t.turns >= 20) s.line = s.reactions.chaos;
        else if ((s.board.hit && !before.hit) || a.action === 'flip' || (s.board.broken && !before.broken))
          s.line = s.reactions.defy;
        else if (s.board.plate || t.turns === 1) s.line = s.reactions.obey;
        if (s.board.spikes > before.spikes) s.line = '碰到刺板了，扣一分。換個方向！';
        checkSeal(s);
        if (s.board.won) s.phase = 'door';
        return [{ type: 'tilted', action: a.action, paths }];
      },
    ),
    idle: player(
      empty,
      (s) => play(s) || (s.idle ? 'Already waiting' : null),
      (s) => {
        s.idle = true;
        s.line = s.reactions.chaos;
        return [{ type: 'waiting' }];
      },
    ),
    rescue: player(
      empty,
      (s) => play(s) || (!s.idle ? 'Try the room first' : null),
      (s) => {
        s.stats.rescue = true;
        s.phase = 'door';
        checkSeal(s);
        return [{ type: 'rescued' }];
      },
    ),
    finishLocal: player(
      empty,
      (s) => (ready(s) || s.phase === 'play' ? null : 'Already finished'),
      (s) => {
        if (ready(s)) return settle(s, { line: '' }, true, true);
        s.local = s.early = true;
        s.phase = 'report';
        return [{ type: 'completed' }];
      },
    ),
    judge: intervention(false),
    inspect: intervention(true),
    substitute: {
      description: 'Use a checked layout when the architect is unavailable.',
      sources: ['system'],
      schema: object({ confirmed: { type: 'string', maxLength: 50 } }),
      validate: (s) => (ready(s) ? null : 'Door unavailable'),
      apply: (s, a) => {
        s.next = a.confirmed;
        return settle(s, defaults(s.index), true);
      },
    },
    again: player(
      empty,
      (s) => (s.phase === 'report' ? null : 'Still playing'),
      (s) => {
        const previous = tally(s.history);
        Object.assign(s, initial(), {
          local: false,
          early: false,
          offline: false,
          grudge: { d: previous.degrees, h: previous.hits },
          line: '上次你翻了 ' + previous.degrees + '°，砸了我 ' + previous.hits + ' 次。這回請走正門！',
        });
        return [{ type: 'entered' }];
      },
    ),
  },
  steps: { design: step(false), report: step(true) },
};
