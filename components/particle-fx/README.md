# Zero-texture 2D particles

`official/particle-fx` adds a transparent 2D overlay canvas on top of any DOM, Canvas 2D, Phaser, or Three.js game to burst sparks, explosions, confetti, coin showers, hit rings, slashes, heal glows, and ambient weather without image files. A fixed TypedArray object pool keeps mobile screens running smoothly at 60 fps, and every burst preset maps to a matching `official/sfx-synth` sound name for same-frame audio-visual feedback.

All particles run strictly in the presentation layer. They never touch `game-core` `ctx.rng` or `game.state`, and `prefers-reduced-motion` automatically lowers particle count by 80% and suppresses flash rings.

## How to ask your AI to use it

Copy either prompt when creating or polishing a game card:

- "Install `official/particle-fx` and spray golden `coinShower` bursts when players collect coins, `explosion` when enemies break, and `confetti` on the victory screen."
- "Wire `official/particle-fx` together with `official/game-juice` so particles freeze during hitstop, and add gentle `ambient('snow')` over the playfield."

## When to use it / when not to

- **Use it** when a DOM, Canvas, Phaser, or Three.js game needs bursts or ambient weather without managing sprite sheets or textures.
- **Skip it** when you need 3D world-space textured particles occluded by 3D meshes (`official/engine-three`), or screen shake / hitstop / floating numbers (pair with `official/game-juice`).

## Install

```sh
hearthroom component add official/particle-fx --dir my-game
hearthroom media manifest my-game
```

After running the second command, give `dist/index.mjs` a short key (such as `particle-fx`) in your asset manifest.

## Minimal example & renderer wirings

```js
const { createParticleFx } = await import(game.assets.url('particle-fx'));

// Standalone (autoLoop: true by default; sleeps at 0% CPU when idle):
const fx = createParticleFx({ container: playArea, maxParticles: 360, dprCap: 2, sfx });
fx.burst('coinShower', 195, 320);
fx.burst('hitRing', 195, 320, { colors: ['#ff4d6d', '#ffffff'] });
const weather = fx.ambient('embers', { rate: 12 });

// Stop ambient or clean up on exit:
weather.stop();
fx.destroy();
```

### Sharing hitstop dt with `official/game-juice` (Canvas / Phaser / Three)

```js
const fx = createParticleFx({ container: playArea, autoLoop: false });
const juice = createJuice({ container: playArea, particles: fx, sfx });

// Inside rAF / Phaser update(time, delta) / Three tick(rawDt):
const dt = juice.step(rawDtMs);
fx.step(dt); // pauses particles cleanly during hitstop
```

## Built-in presets & same-frame `sfx-synth` map

| Burst preset | Visuals | Paired `sfx-synth` cue |
|---|---|---|
| `spark` | High-speed directional lines and stars | `hit` |
| `explosion` | Expanding shockwave ring, flame squares, rising smoke | `explosion` |
| `confetti` | Tumbling multi-color paper strips with air sway | `victory` |
| `coinShower` | Upward golden fountain with sparkle stars | `coin` |
| `comboBurst` | Dual neon rings, star glints, and celebratory confetti | `levelUp` |
| `smoke` | Expanding soft puffs drifting upward | `explosion` |
| `hitRing` | Fast impact ring with radial spark streaks | `hit` |
| `dust` | Soft dispersing puffs for steps and landings | `step` |
| `heal` | Rising green glow dots and `+` glyphs | `heal` |
| `slash` | Tight directional streak burst with star glints | `slash` |
| `hearts` | Drifting pink `♥` glyphs | `powerup` |
| `snow` | Soft falling winter flakes | — |
| `embers` | Rising warm sparks | — |
| `trail` | Optional subtle fading motion trail dots | — |

Ambient presets (`fx.ambient(preset, opts)`): `snow`, `embers`, `dust`, `bubbles`.

Zero-texture shapes (`BurstOverrides.shape`): `circle`, `square`, `star`, `line`, `ring`, `glyph`.

## API summary

- `createParticleFx({ container, maxParticles?: 360, dprCap?: 2, reducedMotion?: 'auto'|boolean, autoLoop?: true, sfx? })`
- `burst(preset, x, y, overrides?)` spawns particles at CSS pixel coordinates `(x, y)` relative to `container` and returns `{ spawned, sfx }`. Pass `{ sfx: false }` to mute a single burst.
- `ambient(preset, { rate?, colors?, scale?, speed? })` starts a continuous emitter and returns `{ stop() }`.
- `step(dtMs)` advances and renders the canvas manually (for `autoLoop: false`).
- `clear()`, `pause()`, `resume()`, `resize()`, `setReducedMotion(on)`, `setSfx(sfx)`, `destroy()`.
