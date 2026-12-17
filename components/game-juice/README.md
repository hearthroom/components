# Game juice and feel

`official/game-juice` turns bare score changes and collisions into crisp physical feedback: trauma screen shake, deadlock-safe hitstop, hit flashes, pooled floating numbers, elastic button punches, and tweens. It runs on DOM, Canvas 2D, Phaser, and Three.js without external assets, and every named feel preset carries a matching `official/sfx-synth` cue name so visuals and sound land on the exact same frame.

All effects live strictly in the presentation layer. They never read `game-core` `ctx.rng` or mutate `game.state`, and `prefers-reduced-motion` is respected automatically.

## How to ask your AI to use it

Copy either prompt when building or polishing a game card:

- "Install `official/game-juice` and `official/particle-fx` into my game. Add a quick hitstop, screen shake, white flash, and floating damage numbers when enemies get hit, and a gold bounce when coins are picked up."
- "Wire `official/game-juice` into my card game so invalid moves shake the card, critical plays trigger `juice.cue('crit')`, and score badges punch smoothly."

## When to use it / when not to

- **Use it** when any DOM, Canvas, Phaser, or Three.js game needs screen shake, hitstop, hit flash, floating numbers, elastic punch, or same-frame audio-visual feedback.
- **Skip it** for physics or camera follow (`official/engine-phaser` / `official/engine-three`), full-screen scene transitions (`official/adv-kit`), or sound synthesis itself (`official/sfx-synth`).

## Install

```sh
hearthroom component add official/game-juice --dir my-game
hearthroom media manifest my-game
```

After running the second command, give `dist/index.mjs` a short key (such as `game-juice`) in your asset manifest.

## Minimal example & four renderer wirings

```js
const { createJuice } = await import(game.assets.url('game-juice'));

const juice = createJuice({
  container: playArea,  // mounts the floating-text layer
  shakeTarget: host,    // optional DOM element for applyShake()
  sfx,                  // optional official/sfx-synth instance (same-frame audio)
  particles: fx,        // optional official/particle-fx instance
});

// Trigger visuals, particles, and sound on the exact same frame:
juice.cue('pickup', { x: 180, y: 220, text: '+30', punchTarget: scoreEl });
juice.cue('hurt', { x: 180, y: 220, text: 'BUMP', flashTarget: playArea });
```

### Wiring into each renderer

```js
// 1. DOM game (no custom rAF loop needed — autoLoop sleeps when idle)
const domJuice = createJuice({ container: root, shakeTarget: boardEl, autoLoop: true, sfx });
domJuice.cue('stamp', { x: 160, y: 120, text: 'APPROVED', punchTarget: stampBtn });

// 2. Canvas 2D loop
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
ctx.save();
ctx.translate(off.x, off.y);
ctx.rotate((off.angleDeg * Math.PI) / 180);
drawScene(dt);
ctx.restore();

// 3. Phaser scene update(time, delta)
const dt = juice.step(delta);
const off = juice.shakeOffset();
this.cameras.main.setScroll(off.x, off.y);
this.cameras.main.setRotation((off.angleDeg * Math.PI) / 180);
fx.step(dt); // particles freeze in sync with hitstop

// 4. Three.js tick(rawDtMs)
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
camera.position.set(baseX + off.x * 0.02, baseY + off.y * 0.02, baseZ);
camera.rotation.z = (off.angleDeg * Math.PI) / 180;
fx.step(dt);
```

## Named presets (same-frame audio-visual map)

| Preset | Default feel | Paired `sfx-synth` cue | Paired `particle-fx` burst |
|---|---|---|---|
| `hit` | Medium shake, 55 ms hitstop, white flash | `hit` | `spark` |
| `crit` | Heavy shake, 95 ms hitstop, gold flash | `crit` | `hitRing` |
| `hurt` | Strong shake, 75 ms hitstop, red flash | `hurt` | `hitRing` |
| `pickup` | Light shake, gold flash, coin pop | `pickup` | `coinShower` |
| `comboUp` | Celebratory shake, 36 ms hitstop, cyan flash, 1.55× badge punch | `levelUp` | `comboBurst` |
| `powerup` | Crisp shake, 40 ms hitstop, cyan flash | `powerup` | `spark` |
| `explode` | Peak shake, 85 ms hitstop, amber flash | `explosion` | `explosion` |
| `heal` | Soft green flash, heal pop | `heal` | `heal` |
| `slash` | Snappy shake, 45 ms hitstop, flash | `slash` | `slash` |
| `stamp` | Firm thud shake, 35 ms hitstop | `stamp` | `dust` |
| `levelUp` | Celebratory shake, gold flash | `levelUp` | `confetti` |
| `victory` | Light shake, gold flash | `victory` | `confetti` |
| `gameover` | Heavy shake, 110 ms hitstop, red flash | `gameover` | `smoke` |
| `click` | Elastic 1.12× punch | `click` | — |
| `reject` | Quick shake, soft red flash | `cancel` | `dust` |

## API summary

- `createJuice({ container?, shakeTarget?, reducedMotion?: 'auto'|boolean, maxShakePx?: 14, maxShakeDeg?: 2.5, maxHitstopMs?: 250, maxFloatingTexts?: 40, autoLoop?: false, sfx?, particles?, onCue? })`
- `step(rawDtMs)` advances shake, flash, floating text, punches, and tweens, returning visual `dt` (`0` during hitstop). Keep fixed-tick `game-core` rules on raw time so replays remain deterministic.
- `shake(trauma, { dirX?, dirY?, decay? })`, `shakeOffset()`, `applyShake(el?)`
- `hitstop(durationMs)` clamps each freeze to 250 ms and caps cumulative freeze time per second so rapid hits never deadlock the loop.
- `setTimeScale(scale, durationMs?)` clamps to `[0.05, 4]` and restores to `1` on real time.
- `flash(el | (ratio) => void, { color?, durationMs?, opacity? })`
- `floatingText({ text, x, y, preset?: 'damage'|'crit'|'heal'|'coin'|'combo'|'info', color?, scale?, durationMs? })` uses `textContent` only and recycles a fixed DOM pool.
- `tween({ from, to, durationMs, ease?, onUpdate, onDone?, ignoreHitstop? })` (`linear`, `outCubic`, `inOutQuad`, `outBack`, `outElastic`, `outBounce`)
- `punch(el | (scale) => void, { scale?, durationMs?, ease? })`
- `impact(opts)`, `cue(preset, overrides?)`, `clear()`, `setSfx(sfx)`, `setParticles(fx)`, `setReducedMotion(on)`, `destroy()`
- Restyle floating numbers via CSS custom properties (`JUICE_CSS_VARS`): `--hr-juice-font`, `--hr-juice-stroke`, `--hr-juice-damage`, `--hr-juice-crit`, `--hr-juice-heal`, `--hr-juice-coin`, `--hr-juice-combo`, `--hr-juice-info`.
