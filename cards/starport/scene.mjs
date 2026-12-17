// The Phaser scene for Starport Arena. It only draws: rules live in rules.mjs and the page
// steps them on a fixed tick. Every object keeps a dark outline and its own shape, so the
// field reads on light and dark hosts without relying on colour alone (ui-cards §2.1).
import { RULES } from './rules.mjs';

const hex = (css, fallback) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(css || '').trim());
  if (!m) return fallback;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return parseInt(h, 16);
};
const PALETTE = {
  dark: { bg: 0x0d1b2e, grid: 0x1b2d47, star: 0x8fa6c4 },
  light: { bg: 0xe8f0f6, grid: 0xc8d7e5, star: 0x9bb1c7 },
};
const INK = 0x14161c;
const GOLD = 0xf5c542, GOLD_EDGE = 0x5a3d0a;
const PULSE = 0xbfe8ff, PULSE_RING = 0x1d4ed8;
const DANGER_FALLBACK = 0xe5484d;

/**
 * @param {{ view(): { state: object, prev: object|null, alpha: number, replay: null|{ points: number[][], upTo: number },
 *   mode: 'dark'|'light', accent: string, danger: string } }} model
 */
export function starportScene(model) {
  let g = null, fx = [], texts = [];
  const stars = Array.from({ length: 48 }, (_, i) => [(i * 7919) % 1000 / 1000, (i * 104729) % 997 / 997, 1 + (i % 3)]);

  function fit(scene, arena) {
    const w = scene.scale.width, h = scene.scale.height;
    const k = Math.min(w / arena.w, h / arena.h);
    return { k, ox: (w - arena.w * k) / 2, oy: (h - arena.h * k) / 2, w, h };
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  function ring(gr, x, y, r, width, color, alpha = 1) {
    gr.lineStyle(width, color, alpha);
    gr.strokeCircle(x, y, r);
  }
  function dashedRing(gr, x, y, r, width, color, n = 14) {
    gr.lineStyle(width, color, 1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      gr.beginPath();
      gr.arc(x, y, r, a, a + (Math.PI / n), false);
      gr.strokePath();
    }
  }

  function draw(scene) {
    const v = model.view();
    const s = v.state;
    const pal = PALETTE[v.mode] || PALETTE.dark;
    const accent = hex(v.accent, 0xff6d97);
    const danger = hex(v.danger, DANGER_FALLBACK);
    const { k, ox, oy, w, h } = fit(scene, s.arena);
    const X = (x) => ox + x * k, Y = (y) => oy + y * k;
    g.clear();
    g.fillStyle(pal.bg, 1);
    g.fillRect(0, 0, w, h);
    g.lineStyle(1, pal.grid, 1);
    const step = 60 * k;
    for (let x = ox % step; x < w; x += step) g.lineBetween(x, 0, x, h);
    for (let y = oy % step; y < h; y += step) g.lineBetween(0, y, w, y);
    if (v.mode === 'dark') for (const [sx, sy, r] of stars) { g.fillStyle(pal.star, 0.7); g.fillCircle(sx * w, sy * h, r * 0.8); }
    // The field's edge, so the player sees where the walls are.
    g.lineStyle(2, pal.grid, 1);
    g.strokeRect(X(0), Y(0), s.arena.w * k, s.arena.h * k);

    for (const b of s.buoys) {
      const x = X(b.x), y = Y(b.y), r = RULES.buoyRadius * k;
      g.fillStyle(0x20232b, 1); g.fillCircle(x, y, r);
      ring(g, x, y, r - 2.25 * k, 4.5 * k, danger);
      ring(g, x, y, r, 1.5, INK);
      g.fillStyle(danger, 1); g.fillCircle(x, y, 3.5 * k);
    }
    if (s.pulse) {
      const x = X(s.pulse.x), y = Y(s.pulse.y), r = RULES.ringRadius * k;
      ring(g, x, y, r, 3 * k, PULSE_RING);
      dashedRing(g, x, y, r - 6 * k, 2 * k, PULSE);
      const d = RULES.coreRadius * k;
      g.fillStyle(PULSE, 1);
      g.lineStyle(2.5 * k, INK, 1);
      g.beginPath(); g.moveTo(x, y - d); g.lineTo(x + d * 0.8, y); g.lineTo(x, y + d); g.lineTo(x - d * 0.8, y); g.closePath();
      g.fillPath(); g.strokePath();
    }
    s.cores.forEach((c, i) => {
      const x = X(c.x), y = Y(c.y), r = RULES.coreRadius * k;
      if (s.phase === 'ready' && i === 0) {
        const t = (scene.time.now % 1400) / 1400;
        g.fillStyle(GOLD, 0.25 * (1 - t)); g.fillCircle(x, y, r * (1.4 + t));
      }
      g.fillStyle(GOLD, 1); g.fillCircle(x, y, r);
      g.lineStyle(2.5 * k, GOLD_EDGE, 1); g.strokeCircle(x, y, r);
      g.fillStyle(0xffffff, 0.85); g.fillCircle(x - r * 0.35, y - r * 0.35, r * 0.22);
    });

    if (v.replay) {
      const pts = v.replay.points;
      g.lineStyle(3, accent, 0.9);
      const upto = Math.min(pts.length - 1, Math.floor(v.replay.upTo));
      for (let i = 0; i < upto; i += 2) {
        const a = pts[i], b = pts[Math.min(i + 1, upto)];
        g.lineBetween(X(a[0]), Y(a[1]), X(b[0]), Y(b[1]));
      }
      const f = v.replay.upTo - upto;
      const a = pts[upto], b = pts[Math.min(upto + 1, pts.length - 1)];
      drawShip(g, X(lerp(a[0], b[0], f)), Y(lerp(a[1], b[1], f)), Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, k, accent, null);
    } else {
      const p = v.prev?.ship ?? s.ship;
      const x = X(lerp(p.x, s.ship.x, v.alpha)), y = Y(lerp(p.y, s.ship.y, v.alpha));
      const moving = Math.abs(s.ship.vx) + Math.abs(s.ship.vy) > 0;
      if (moving) model.heading = Math.atan2(s.ship.vy, s.ship.vx) + Math.PI / 2;
      drawShip(g, x, y, model.heading ?? 0, k, accent, s.ship);
    }
    fx = fx.filter((f) => {
      const t = (scene.time.now - f.at) / 450;
      if (t >= 1) return false;
      ring(g, X(f.x), Y(f.y), (RULES.coreRadius + 30 * t) * k, 3 * (1 - t), f.color, 1 - t);
      return true;
    });
    texts = texts.filter((tx) => {
      const t = (scene.time.now - tx.at) / 700;
      if (t >= 1) { tx.obj.destroy(); return false; }
      tx.obj.setPosition(X(tx.x), Y(tx.y) - 30 * t);
      tx.obj.setAlpha(1 - t);
      return true;
    });
  }

  function drawShip(gr, x, y, angle, k, accent, ship) {
    const size = 22 * k * (ship?.dash ? 1.25 : 1);
    if (ship?.dash) { gr.fillStyle(accent, 0.25); gr.fillCircle(x, y, size * 1.6); }
    if (ship?.inv && !ship.dash && Math.floor(ship.inv / 3) % 2) return; // blink while bumped
    if (ship) {
      const cool = ship.cool / RULES.dashCooldown;
      gr.lineStyle(4.5 * k, INK, 0.45); gr.strokeCircle(x, y, 30 * k);
      if (cool > 0) {
        gr.lineStyle(4.5 * k, accent, 1);
        gr.beginPath(); gr.arc(x, y, 30 * k, -Math.PI / 2, -Math.PI / 2 + (1 - cool) * Math.PI * 2, false); gr.strokePath();
      }
    }
    const pt = (dx, dy) => [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dx * Math.sin(angle) + dy * Math.cos(angle)];
    const [a, b, c] = [pt(0, -size), pt(size * 0.78, size * 0.7), pt(-size * 0.78, size * 0.7)];
    gr.fillStyle(0xffffff, 1);
    gr.lineStyle(3 * k, INK, 1);
    gr.beginPath(); gr.moveTo(...a); gr.lineTo(...b); gr.lineTo(...c); gr.closePath();
    gr.fillPath(); gr.strokePath();
  }

  return {
    create(ctx) {
      g = ctx.scene.add.graphics();
      fx = [];
      texts = [];
    },
    update(ctx, time, delta) {
      model.tick?.(delta);
      if (g) draw(ctx.scene);
    },
    onEvents(ctx, events) {
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      for (const e of events) {
        if (e.type === 'core' || e.type === 'pulse') {
          if (!reduce) fx.push({ x: e.x, y: e.y, at: ctx.scene.time.now, color: e.type === 'pulse' ? PULSE : GOLD });
          const obj = ctx.scene.add.text(0, 0, '+' + e.gain, { fontFamily: 'system-ui, sans-serif', fontSize: '18px', fontStyle: 'bold', color: '#ffffff', stroke: '#14161c', strokeThickness: 4 }).setOrigin(0.5);
          texts.push({ obj, x: e.x, y: e.y - 24, at: ctx.scene.time.now });
        }
        model.sound?.(e.type);
      }
    },
    rebuild() {},
  };
}
