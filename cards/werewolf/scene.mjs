import { x, y, tile, floor, cup, alive, patrol, moving, tickMs } from './game.mjs';

// A hand-drawn 13-tile board. The outer ring is scenery, never a walkable square.
const cell = 56,
  side = cell * 13;
const px = (i) => (x(i) + 1.5) * cell,
  py = (i) => (y(i) + 1.5) * cell;
export const colors = {
  you: '#ff6e68',
  seer: '#cba2ff',
  cook: '#ffc477',
  knight: '#8ccaff',
  clerk: '#86dfc0',
};
function box(c, a, b, w, h, color) {
  c.fillStyle = color;
  c.fillRect(a, b, w, h);
}
function text(c, line, a, b, size, color) {
  c.font = 'bold ' + size + 'px system-ui,sans-serif';
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(line, a, b, 106);
}
function glow(c, a, b, n, color) {
  const gradient = c.createRadialGradient(a, b, 1, a, b, n);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  box(c, a - n, b - n, 2 * n, 2 * n, gradient);
}
function diamond(c, a, b, r, color) {
  c.save();
  c.translate(a, b);
  c.rotate(Math.PI / 4);
  box(c, -r, -r, r * 2, r * 2, color);
  c.restore();
}
function shelf(c, a, b, type) {
  c.save();
  c.translate(a, b);
  box(c, -25, -21, 50, 48, '#0b0d19');
  box(c, -23, -20, 46, 40, '#704331');
  for (let n = 0; n < 2; n++) {
    box(c, -21, -17 + n * 19, 42, 16, '#321f2a');
    for (let j = 0; j < 6; j++) {
      const h = 9 + ((j * 7 + n * 2) % 6);
      box(
        c,
        -20 + 7 * j,
        -2 + 19 * n - h,
        5,
        h,
        type === 'book' ? ['#bd7642', '#8e4055', '#418186', '#cdaa72'][(j + n) % 4] : '#94a8a3',
      );
      box(c, -20 + 7 * j, -h + 19 * n, 5, 2, '#edbb6a');
    }
  }
  box(c, -23, -21, 46, 3, '#cd9053');
  c.restore();
}
function scenery(c, words) {
  box(c, 0, 0, side, side, '#100f1c');
  for (let j = 0; j < 13; j++)
    for (let i = 0; i < 13; i++) {
      const a = i * cell,
        b = j * cell;
      const inside = i > 0 && i < 12 && j > 0 && j < 12;
      if (!inside || !floor(tile(i - 1, j - 1))) {
        for (let k = 0; k < 3; k++) {
          box(c, a + 1, b + k * 17 + 2, 54, 15, ['#39354b', '#413949', '#343348'][(i + j + k) % 3]);
          box(c, a + 1, b + k * 17 + 2, 54, 2, '#655469');
          box(c, a + 13 + (k % 2) * 25, b + k * 17 + 2, 3, 15, '#1b1a2c');
        }
        box(c, a, b + 51, 56, 5, '#151426');
        continue;
      }
      const base =
        i === 6 || j === 6
          ? '#46435b'
          : j < 6
            ? i < 6
              ? '#6b454b'
              : '#575373'
            : i < 6
              ? '#554253'
              : '#315555';
      box(c, a + 1, b + 1, 54, 54, base);
      box(c, a + 2, b + 1, 52, 2, '#ffffff22');
      box(c, a + 2, b + 51, 52, 4, '#00000025');
      if ((i + j) % 2) box(c, a + 1, b + 1, 54, 54, '#080c2221');
      for (let k = 0; k < 3; k++)
        box(
          c,
          a + 6 + ((i * 5 + j * 11 + k * 12) % 35),
          b + 8 + ((i * k * 9 + j * 3) % 35),
          6,
          3,
          '#eeeeff18',
        );
      if (i === 6 || j === 6) {
        box(c, a + (i === 6 ? 7 : 0), b + (j === 6 ? 7 : 0), i === 6 ? 42 : 56, j === 6 ? 42 : 56, '#743044');
        diamond(c, a + 28, b + 28, 6, '#ad6460');
        diamond(c, a + 28, b + 28, 3, '#743044');
      }
    }
  for (let i = 1; i <= 4; i++) shelf(c, (i + 0.5) * cell, 28, 'book');
  for (let i = 8; i <= 11; i++) shelf(c, (i + 0.5) * cell, 28, 'plate');
  for (const [a, b] of [
    [26, 465],
    [26, 522],
    [26, 579],
    [26, 636],
    [87, 696],
    [143, 696],
  ]) {
    box(c, a - 19, b - 22, 38, 46, '#3d2027');
    box(c, a - 16, b - 20, 32, 42, '#975944');
    box(c, a - 16, b - 14, 32, 5, '#ceb084');
    box(c, a - 16, b + 10, 32, 5, '#ceb084');
    box(c, a - 9, b - 20, 4, 42, '#f4ac633b');
  }
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 3; j++) {
      const a = i < 8 ? 698 + (j - 1) * 13 : 695 - (i - 7) * 51 + j * 10,
        b = i < 8 ? 450 + i * 29 + j * 6 : 694 + j * 4;
      diamond(c, a, b, 16, '#153a38');
      diamond(c, a - 3, b - 5, 12, '#3e7860');
      diamond(c, a + 2, b - 10, 6, j === 1 ? '#ff9587' : '#83ac72');
    }
  for (const a of [30, side - 30, cell * 5.5, cell * 7.5])
    for (const b of [cell * 1.5, cell * 9.5]) {
      box(c, a - 6, b - 1, 12, 22, '#412638');
      box(c, a - 10, b - 3, 20, 8, '#cf9153');
      glow(c, a, b - 7, 78, '#ffa438bd');
      diamond(c, a, b - 10, 9, '#ff9845');
      diamond(c, a, b - 9, 5, '#fff2a0');
    }
  for (const [a, b, label] of [
    [3, 0.5, words.study],
    [10, 0.5, words.kitchen],
    [3, 12.5, words.cellar],
    [10, 12.5, words.garden],
    [6.5, 0.5, words.hall],
  ]) {
    box(c, a * cell - 56, b * cell - 18, 112, 36, '#171424ec');
    text(c, label, a * cell, b * cell, 25, '#f1d6ac');
  }
}
const sprites = {
  you: [
    '   rrrr   ',
    '  rrrrrr  ',
    ' rrrhhrrr ',
    ' rr....rr ',
    ' r.hy.y.r ',
    ' r......r ',
    '  rrrrrr  ',
    ' rrryyrrr ',
    ' rr.rr.rr ',
    'r..rrrr..r',
    '  bb  bb  ',
  ],
  seer: [
    '     hh   ',
    '    rrr   ',
    '   rrrr   ',
    '  rrhrrr  ',
    'yyyyyyyyyy',
    ' hh....hh ',
    ' h.y..y.h ',
    '  hhhhhhh ',
    '  rryyrr  ',
    ' rrrrrrrr ',
    ' rr....rr ',
  ],
  cook: [
    '  hh  hh  ',
    ' hhhhhhhh ',
    'hhhhhhhhhh',
    ' hhhhhhhh ',
    '  rrrrrr  ',
    ' rs....sr ',
    ' rs.ss.sr ',
    '  ssssss  ',
    ' rrhhhhrr ',
    ' rhhhhhhr ',
    '  bb  bb  ',
  ],
  knight: [
    '  rrrr    ',
    '     rr   ',
    '  hhhhhh  ',
    ' hhhrrhhh ',
    ' hrhrrhrh ',
    ' h......h ',
    ' hh.rr.hh ',
    '  hhhhhh  ',
    ' hhrhhryh ',
    ' rhhhhhr  ',
    '  bb  bb  ',
  ],
  clerk: [
    '   rrrr   ',
    '  rrrrrr  ',
    '  rryyrr  ',
    ' rrrrrrrr ',
    '  ssssss  ',
    ' y..yy..y ',
    '  ssssss  ',
    '   hhhh   ',
    ' rrhrrhrr ',
    '  rrhhrr  ',
    '  bb  bb  ',
  ],
  cup: [
    '          ',
    'hyyyyyyyyh',
    'yhyhhhhyyy',
    'yhyrrrrhyy',
    ' yyyyyyyy ',
    '   yyyy   ',
    '    yy    ',
    '    hy    ',
    '   yyyy   ',
    '  hyyyyy  ',
    '          ',
  ],
};
function sprite(c, id, a, b) {
  const palette = {
    h: '#fff4d2',
    y: '#ffcf54',
    s: '#deb183',
    r: colors[id] || '#cf5042',
    b: '#191424',
    '.': '#191424',
  };
  c.save();
  c.translate(Math.round(a) - 20, Math.round(b) - 25);
  box(c, -2, 38, 44, 9, '#100d1b96');
  for (const outline of [true, false])
    sprites[id].forEach((row, j) =>
      [...row].forEach((p, i) => {
        if (p !== ' ')
          outline ? box(c, i * 4 - 2, j * 4 - 2, 8, 8, '#130f20') : box(c, i * 4, j * 4, 4, 4, palette[p]);
      }),
    );
  c.restore();
}
function paint(c, bg, s, words) {
  c.drawImage(bg, 0, 0);
  if (s.phase === 'dark') box(c, 0, 0, side, side, '#06052560');
  for (const point of s.path) diamond(c, px(point), py(point), 4, '#ffdd9a');
  const team = alive(s).map((id) => ({ id, ...patrol(s, id) }));
  for (const { at, cells } of team) {
    const end = cells.at(-1),
      a = px(at),
      b = py(at);
    c.save();
    c.translate(a, b);
    c.rotate(Math.atan2(py(end) - b, px(end) - a));
    const distance = (cells.length - 1) * cell + 26;
    const light = c.createLinearGradient(0, 0, distance, 0);
    light.addColorStop(0, '#ffda73ed');
    light.addColorStop(1, '#fff5af54');
    c.fillStyle = light;
    c.beginPath();
    c.moveTo(0, -5);
    c.lineTo(distance, -27);
    c.lineTo(distance, 27);
    c.lineTo(0, 5);
    c.fill();
    c.restore();
  }
  for (const d of s.drops) {
    diamond(c, px(d.at), py(d.at), 14, '#181229');
    diamond(c, px(d.at), py(d.at), 9, colors[d.who]);
  }
  for (const { id, at } of team) sprite(c, id, px(at), py(at));
  if (['intro', 'hunt'].includes(s.phase)) {
    glow(c, px(cup), py(cup), 84, '#ffcf49');
    sprite(c, 'cup', px(cup), py(cup));
    text(c, words.cup, px(cup), py(cup) + 39, 24, '#fff0ac');
  }
  const a = px(s.at),
    b = py(s.at);
  glow(c, a, b, 65, s.lit.length ? '#ff152d' : '#ff635441');
  sprite(c, 'you', a, b);
  // Keep the top row's nameplate clear of the room signs.
  const direction = y(s.at) === 0 ? 1 : -1;
  const center = b + direction * 44;
  const width = Math.max(52, [...words.you].length * 22 + 8);
  box(c, a - width / 2, center - 15, width, 30, '#ab2b3c');
  text(c, words.you, a, center, 22, '#fff6da');
  diamond(c, a, b + direction * 30, 4, '#ab2b3c');
}
export function guildScene(active, words) {
  let elapsed = 0,
    texture,
    image,
    bg;
  const resize = (scene) => {
    const { width, height } = scene.scale;
    image.setPosition(width / 2, height / 2).setDisplaySize(Math.min(width, height), Math.min(width, height));
  };
  function draw(ctx) {
    paint(texture.context, bg, ctx.game.state, words);
    texture.refresh();
  }
  return {
    create(ctx) {
      const { scene } = ctx;
      elapsed = 0;
      bg = document.createElement('canvas');
      bg.width = bg.height = side;
      scenery(bg.getContext('2d'), words);
      texture = scene.textures.createCanvas('manor', side, side);
      image = scene.add.image(0, 0, 'manor');
      resize(scene);
      scene.scale.on('resize', () => resize(scene));
      draw(ctx);
      scene.input.on('pointerdown', (pointer) => {
        if (!active()) return;
        const i = Math.floor(((pointer.x - image.x) / image.displayWidth) * 13 + 5.5);
        const j = Math.floor(((pointer.y - image.y) / image.displayHeight) * 13 + 5.5);
        if (i >= 0 && j >= 0 && i < 11 && j < 11 && floor(tile(i, j)))
          ctx.dispatch('walk', { to: tile(i, j) });
      });
    },
    update(ctx, time, delta) {
      if (!active() || !moving(ctx.game.state)) {
        elapsed = 0;
        return;
      }
      elapsed += delta;
      while (elapsed >= tickMs) {
        elapsed -= tickMs;
        if (!ctx.game.dispatch('tick', {}, { source: 'system' }).ok) break;
      }
    },
    onEvents: draw,
    rebuild: draw,
  };
}
