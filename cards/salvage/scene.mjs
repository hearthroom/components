import { pool, angle, LIMIT } from './game.mjs';
import { paint } from './art.mjs';

export const POOL_SIZE = { width: 800, height: 680 };

export function sceneFor(ui) {
  let offset = 0,
    clock = 0,
    started = false,
    state,
    shot,
    surface,
    image;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function reset(ctx) {
    state = ctx.game.state;
    shot = null;
    clock = state.ready;
    offset = state.offset ?? 0;
    started = clock > 0;
    ui.draw(state);
  }
  function shoot(ctx) {
    if (!ui.enabled() || !state || shot || state.phase !== 'pool') return;
    started = true;
    ctx.dispatch('cast', { ms: Math.floor(clock), offset: Math.floor(offset) });
  }
  function update(ctx, _time, delta) {
    if (!state || (!shot && state.phase !== 'pool')) return;
    if (started) clock += Math.min(delta, 60);
    // Practice the swing for as long as needed. The first release starts 20 s.
    if (!shot && started && clock >= LIMIT) {
      ctx.dispatch('finish', { ms: LIMIT });
      return;
    }
    if (!started) offset = (offset + Math.min(delta, 60)) % (Math.PI * 1260);
    const a = angle(clock + offset);
    const hook = { x: 200 + Math.sin(a) * 49, y: 19 + Math.cos(a) * 49 };
    let carried;
    if (shot) {
      if (clock >= shot.end) {
        shot = null;
        state = ctx.game.state;
        ui.draw(state);
        if (state.phase !== 'pool') return;
      } else {
        const out = clock < shot.reach;
        const ratio = out
          ? (clock - shot.ms) / (shot.reach - shot.ms)
          : (shot.end - clock) / (shot.end - shot.reach);
        hook.x = 200 + (shot.x - 200) * ratio;
        hook.y = 19 + (shot.y - 19) * ratio;
        if (!out && shot.name && shot.kind !== 'shield') carried = { ...shot, r: 21 };
      }
    }
    const objects = pool(state, clock).filter((o) => o.slot !== carried?.slot);
    for (const obj of objects) obj.name = ui.label(state.id, obj);
    paint(surface.context, objects, clock, hook, carried, reduced);
    surface.refresh();
    if (ui.waiting()) {
      const game = ctx.scene.game;
      game.events.once('postrender', () => ui.painted(game.canvas));
    }
    ui.tick(started ? Math.max(0, Math.ceil((LIMIT - clock) / 1000)) : 20, shot, started);
  }
  return {
    create(ctx) {
      const scene = ctx.scene;
      surface = scene.textures.createCanvas('pool', POOL_SIZE.width, POOL_SIZE.height);
      surface.context.scale(2, 2);
      image = scene.add.image(0, 0, 'pool').setOrigin(0);
      const size = () => image.setDisplaySize(scene.scale.width, scene.scale.height);
      size();
      scene.scale.on('resize', size);
      scene.input.on('pointerdown', () => shoot(ctx));
      ui.fire = () => shoot(ctx);
      if (!state) reset(ctx);
      else ui.draw(state);
    },
    invalidate() {
      state = null;
      shot = null;
    },
    rebuild: reset,
    update,
    onEvents(ctx, events) {
      const cast = events.find((e) => e.type === 'hook');
      if (cast) shot = cast.shot;
      else reset(ctx);
    },
  };
}
