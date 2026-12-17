# Procedural SFX Synth (`official/sfx-synth`)

`official/sfx-synth` gives any game card 32 ready-to-use interactive sound effects and a bilingual text-to-sound synthesizer in under 20 KB, with zero audio files, zero WASM, and zero network requests. It layers transients, musical intervals, resonant filters, and pulse/noise textures on Web Audio so clicks, hits, coins, card flips, stamps, and explosions sound like a finished game.

## How to ask an AI agent to add it

Copy either prompt when building or polishing a game card:

- "Install `official/sfx-synth` into my game and wire `click`, `confirm`, `hit`, `crit`, `coin`, and `victory` sounds with subtle pitch variation."
- "Use `official/sfx-synth` to add `cardFlip`, `stamp`, and `alert` sounds, plus a custom heavy wooden gavel sound generated with `describe`."

## When to use it

- **Use it** for immediate interactive feedback: UI clicks, hits, pickups, card flips, dice rolls, magic spells, stamps, gavels, and alerts.
- **Do not use it** for continuous background music that shifts with game tension or AI waiting states; use `official/adaptive-music` for that. Both components share one `AudioContext` cleanly.

## Install

```sh
hearthroom component add official/sfx-synth --dir my-game
hearthroom media manifest my-game
```

Give `dist/index.mjs` a short key (such as `sfx-synth`) in the asset manifest, then load and play it in your card:

```js
const { createSfxSynth } = await import(game.assets.url('sfx-synth'));

const sfx = createSfxSynth({ volume: 0.85 });
stage.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

sfx.define('slimeHit', sfx.describe('wet slime hit with wooden stick', 'v1'));

game.on('coin', () => sfx.play('coin', { vary: 0.08 }));
game.on('hit', () => sfx.play('slimeHit', { vary: 0.14 }));
sdk.on('dispose', () => sfx.destroy());
```

### Sharing an `AudioContext` with `official/adaptive-music`

```js
const ctx = new AudioContext();
const music = new SoundEngine(ctx, score, { wasmUrl, workletUrl });
const sfx = createSfxSynth({ audioContext: ctx, destination: music.g.sfx });
// sfx.destroy() disconnects only sfx-synth nodes and leaves the shared AudioContext open.
```

## Built-in presets (32)

### UI & feedback
| Preset | What it is for |
|---|---|
| `click` | Button clicks and standard menu taps. |
| `hover` | Subtle cursor hover or card focus tick. |
| `confirm` | Crisp two-note confirmation for submitting, buying, or starting a run. |
| `cancel` | Soft downward cue for closing dialogs or backing out. |
| `error` | Low double-buzz when an action is invalid or blocked. |
| `alert` | Urgent two-tone warning for low health, crisis events, or contraband alarms. |
| `typewriter` | Crisp mechanical keystroke for dialogue reveal. |

### Combat & action
| Preset | What it is for |
|---|---|
| `hit` | Weighty body thump and slap for standard attacks. |
| `crit` | Heavy sub-punch with metallic crunch and bright ring for critical hits. |
| `hurt` | Gritty downward impact when the player takes damage. |
| `slash` | Resonant air sweep and steel glint for melee swings. |
| `laser` | Curved sci-fi beam and pulse shot. |
| `explosion` | Layered sub-boom, rumble roar, and initial blast crack. |
| `shield` | Metallic block and resonant deflection for parries or armor hits. |
| `whoosh` | Smooth air rush for dodges, dashes, or fast transitions. |

### Rewards & progression
| Preset | What it is for |
|---|---|
| `coin` | Bright B5-to-E6 metallic chime for coins and scoring. |
| `pickup` | Rising three-note pluck for potions, loot, and materials. |
| `powerup` | Energetic ascending arpeggio with shimmer for buffs and charges. |
| `heal` | Warm harmonic chord bloom for recovery and cleansing. |
| `unlock` | Mechanical latch click followed by a clear bell chime for clues and secrets. |
| `levelUp` | Uplifting major fanfare for leveling up or completing milestones. |
| `victory` | Full celebratory fanfare for clearing a stage or winning a match. |
| `gameover` | Expressive descending cadence for defeat or time-out. |

### Movement, world & magic
| Preset | What it is for |
|---|---|
| `jump` | Springy upward sweep for platform jumps or hopping tokens. |
| `step` | Soft footstep or tile tap; pair with `{ vary: 0.15 }` when repeating. |
| `splash` | Filtered water spray and rising bubbles for liquids or slimes. |
| `magic` | Shimmering vibrato sweep and sparkle dust for spellcasting. |
| `door` | Latch click followed by a solid wooden door thud. |

### Tabletop, cards & judge
| Preset | What it is for |
|---|---|
| `cardFlip` | Crisp paper snap and flutter for drawing, flipping, or swiping cards. |
| `diceRoll` | Staggered tumbling clicks for tabletop and RPG dice checks. |
| `stamp` | Firm rubber-on-paper thump and spring recoil for customs seals or check-ins. |
| `gavel` | Solid hardwood knock and desk resonance for auctions or court verdicts. |

## API summary

| Export / Method | Description |
|---|---|
| `createSfxSynth(options?)` | Creates a synth instance. Options: `audioContext`, `destination`, `volume` (`0..1`, default `0.8`), `muted` (default `false`), `maxVoices` (default `8`). |
| `sfx.unlock()` | Resumes a suspended `AudioContext`; call inside a user gesture. |
| `sfx.play(nameOrPatch, opts?)` | Plays a preset name, custom defined name, or `SfxPatch`. Options: `volume` (`0..2`), `pitch` (`0.25..4`), `pan` (`-1..1`), `vary` (`0..0.3`), `cooldownMs` (default `30`). |
| `sfx.define(name, patch)` | Registers or overrides a named custom patch for zero-latency playback. |
| `preset(name, seed?)` | Returns a cloned `SfxPatch` for a built-in preset; optional `seed` adds deterministic variation. |
| `describe(prompt, seed?)` | Deterministic local English/Chinese rule mapper turning a short description into an `SfxPatch` at zero AI cost. |
| `mutate(patch, amount?, seed?)` | Returns a new mutated copy of a patch (`amount` in `0..1`, default `0.15`) without modifying the input. |
| `sfx.setVolume(v)` / `sfx.setMuted(on)` | Updates output level or mute state; readable via `sfx.volume` and `sfx.muted`. |
| `sfx.activeVoices` | Current number of active playing voices (capped at `maxVoices`). |
| `sfx.destroy()` | Stops active voices and disconnects nodes. Closes the `AudioContext` only if created internally. |
| `PRESET_NAMES` | Frozen array of all 32 built-in preset names. |

## Local audition page

Serve the repository root locally and open `components/sfx-synth/demo/audition.html` in a browser to audition all 32 presets, test rapid-fire `vary`, experiment with `describe()` prompts, and verify coexistence with `official/adaptive-music`.
