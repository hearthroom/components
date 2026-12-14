// x points right, y up, z toward the front. Coordinates use x + 4y + 16z.
export const HOME = 48,
  EXIT = 63;
export const xyz = (n) => [n % 4, (n >> 2) % 4, n >> 4];
const axes = [1, -1, 2, -2, 3, -3];
export const actions = ['flip', 'left', 'right', 'away', 'near'];
export function orient([r, u, f], action) {
  switch (action) {
    case 'flip':
      return [r, -u, -f];
    case 'left':
      return [-u, r, f];
    case 'right':
      return [u, -r, f];
    case 'away':
      return [r, f, -u];
    case 'near':
      return [r, -f, u];
    default:
      throw Error('Unknown rotation');
  }
}
export const rooms = [
  'wall:33,37,41,49,53,57 box:34 cage:38 crack:46 coin:13 switch:32',
  'wall:49,53,57,40 box:2 speaker:18 honey:56 switch:44 coin:45,47 portal:61,28',
  'wall:49,52,37,21 box:17 cage:29 wax:32 honey:16,8 switch:12 spike:39 coin:14,30',
  'wall:49,53,57,36,20 box:0 crack:12 cage:8 switch:51 portal:52,15 honey:23 coin:32,46 spike:40',
  'wall:49,53,57 box:34 cage:38 crack:46 honey:2,6,10,14,22,26,30,54 switch:32 coin:47',
];
const limits = {
  wall: 16,
  spike: 5,
  box: 1,
  speaker: 1,
  cage: 1,
  honey: 10,
  wax: 6,
  switch: 4,
  coin: 6,
  crack: 1,
  portal: 2,
};
export function compile(blocks) {
  if (typeof blocks !== 'string' || !blocks.trim() || blocks.length > 320) throw Error('Bad layout');
  const tiles = Array(64).fill(''),
    groups = {};
  for (const part of blocks.trim().split(/\s+/)) {
    const m = /^([a-z]+):([0-9]+(?:,[0-9]+)*)$/.exec(part);
    if (!m || !Object.hasOwn(limits, m[1])) throw Error('Unknown block');
    const name = m[1],
      cells = (groups[name] ??= []);
    for (const n of m[2].split(',').map(Number)) {
      if (n > 63 || n === HOME || n === EXIT || tiles[n] || cells.length >= limits[name])
        throw Error('Invalid cell');
      tiles[n] = name;
      cells.push(n);
    }
  }
  if (groups.speaker && groups.cage) throw Error('Only one speaker');
  if (groups.portal && groups.portal.length !== 2) throw Error('Unpaired portal');
  return { tiles, groups };
}
export function start({ groups: g }) {
  return {
    hero: HOME,
    box: g.box?.[0] ?? -1,
    speaker: g.speaker?.[0] ?? g.cage?.[0] ?? -1,
    plate: false,
    open: false,
    hit: false,
    broken: false,
    coin: false,
    won: false,
    spikes: 0,
  };
}
function step(n, d) {
  const stride = [0, 1, 4, 16][Math.abs(d)],
    coord = Math.floor(n / stride) % 4;
  if (coord === (d > 0 ? 3 : 0)) return -1;
  return n + Math.sign(d) * stride;
}
// Resolve the frontmost body first. Every object moves once per tilt.
export function slide(room, from, d, paths) {
  if (!axes.includes(d)) throw Error('Unknown gravity');
  const s = { ...from },
    { tiles, groups } = room;
  const depth = (k) => xyz(s[k])[Math.abs(d) - 1] * Math.sign(d);
  const queue = ['hero', 'box', 'speaker']
    .filter((k) => s[k] >= 0 && !(k === 'speaker' && groups.cage))
    .sort((a, b) => depth(b) - depth(a));
  for (const k of queue) {
    if (s[k] < 0) continue;
    let wax = false,
      teleported = false;
    const move = (n) => {
      s[k] = n;
      paths?.[k].push(n);
    };
    for (let i = 0; i < 9; i++) {
      let n = step(s[k], d);
      if (n < 0) break;
      if (tiles[n] === 'portal' && !teleported) {
        const [a, b] = groups.portal;
        n = n === a ? b : a;
        teleported = true;
      }
      const tile = tiles[n];
      if (tile === 'wall' || n === s.hero || n === s.box) break;
      if (n === s.speaker) {
        if (k !== 'box') break;
        s.speaker = -1;
        s.hit = true;
      }
      if (n === EXIT && !s.open) break;
      if (tile === 'crack' && !s.broken) {
        if (k === 'hero') break;
        s.open = s.broken = true;
      }
      if (tile === 'spike' && d === 2) {
        if (k === 'hero') s.spikes++;
        break;
      }
      move(n);
      if (tile === 'switch' && k !== 'speaker') s.open = s.plate = true;
      if (k === 'hero') {
        if (tile === 'coin') s.coin = true;
        if (n === EXIT) {
          s.won = true;
          break;
        }
      }
      if (tile === 'wax') wax = true;
      if (tile === 'honey' && !wax) break;
    }
  }
  return s;
}
// A bounded search may reject a complex valid design. It never admits an
// unproved one. Score, coins and narration cannot affect movement.
export function solve(room, initial = start(room), gravity = -2) {
  const key = (s) => [s.hero, s.box, s.speaker, +s.open, +s.broken].join();
  const seen = new Set([key(initial) + '/' + gravity]),
    queue = [[initial, [], gravity]];
  for (let i = 0; i < queue.length && i < 1600; i++) {
    const [s, path, last] = queue[i];
    for (const d of axes) {
      if (d === last) continue;
      const t = slide(room, s, d);
      if (t.won) return [...path, d];
      const id = key(t) + '/' + d;
      if (!seen.has(id)) {
        seen.add(id);
        queue.push([t, [...path, d], d]);
      }
    }
  }
  return null;
}
export function choose(blocks, index) {
  try {
    const room = compile(blocks);
    if (solve(room)) return { blocks, replaced: false };
  } catch {
    /* Reject malformed layouts before mounting any mesh. */
  }
  return { blocks: rooms[index], replaced: true };
}
