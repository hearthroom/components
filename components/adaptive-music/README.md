# Adaptive music

A music engine that composes as the game plays. It does not play recorded tracks.
The card describes its musical world as score data: layers, keys and motifs. The
card then tells the engine which scene the player is in. The engine writes one bar
at a time from that description and moves between scenes at phrase boundaries,
with a three-bar crossfade.

While the AI is generating, it plays waiting music. When the reply arrives, it
resolves with a cadence (the chords that close a phrase).

The engine plays through a small Rust synthesizer compiled to WebAssembly and run
in an AudioWorklet. Without the worklet or the wasm, it plays through a plain Web
Audio ensemble with the same pitches, timing and mix graph.

## When to use it

- Your game has moods that change with play (calm, tense, night, a boss), and a
  looping track would repeat or cut abruptly.
- You want the wait for the AI to feel like part of the game, not dead air.
- You want music that costs tens of kilobytes (the synth and your score), not megabytes of audio.

For one fixed track or a few sound effects, plain audio assets are simpler.

## Install

Copy `src/` into your card's assets and build the wasm (below). Then list the
worklet and the wasm in the asset manifest, for example as `music/synth-worklet.js`
and `music/adaptive_synth.wasm`.

## Files

| Path | What it is |
|---|---|
| `src/conductor.mjs` | `Conductor`: turns score data and the current scene into bars of notes. No audio. |
| `src/theory.mjs` | Modes, chords on scale degrees, voice leading. |
| `src/meter.mjs` | Loudness metering used by the tests. |
| `src/runtime.mjs` | `SoundEngine`: schedules the conductor into Web Audio, the mix graph, pause and resume. |
| `src/synth-worklet.js` | The AudioWorklet processor `adaptive-synth` that hosts the wasm. |
| `synth/` | The synthesizer crate `adaptive-synth`. |

Build the wasm:

```sh
cd components/adaptive-music/synth
cargo build --release --target wasm32-unknown-unknown
# target/wasm32-unknown-unknown/release/adaptive_synth.wasm
```

## Interface: score data

```js
const score = {
  scene: { layer: 'calm' },              // first scene; idiom and motif default to 'common'
  idioms: {                              // key, mode and lead instrument; 'common' is the fallback
    common: { tonic: 0, mode: 'ionian', lead: 'clarinet' },
    night:  { tonic: 9, mode: 'aeolian', lead: 'violin' },
  },
  layers: {                              // intensity levels
    calm:  { bpm: 80,  pad: 'strings', voices: 3, drums: false },
    tense: { bpm: 100, pad: 'brass',   voices: 4, drums: true, mode: 'harmonic' },
  },
  motifs: {                              // [scale degree or null for a rest, length in quarter notes]
    common: [[0, 1], [2, 1], [4, 1], [null, 1]],
  },
  effects:  { pick:  { notes: [['pluck', 4, 0, 0.1, 0.8]] } },             // [inst, semitones, at, dur, vel]
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true, essential: true } },
};
```

- **Modes:** `ionian`, `lydian`, `mixolydian`, `dorian`, `aeolian`, `harmonic`, `phrygian`.
  A layer's `mode` overrides its idiom's mode.
- **Instruments:** `piano`, `strings`, `flute`, `bell`, `pluck`, `bass`, `brass`,
  `violin`, `cello`, `clarinet`, `bassoon`, `horn`, `timp`, `kick`, `snare`, `tick`.
- **Scenes:** a scene names a `layer`, an `idiom` and a `motif`. It may also set `pad`,
  which overrides the layer's pad, and `accent`, an off-beat instrument.
- **Effects and stingers:** these play on the effects bus.
  - Their thirds follow the current mode.
  - `duck` dips the music for about two seconds.
  - With reduced sound on, only cues marked `essential` play.

## Minimal example: wiring it into a card

Copy `src/` into the card's assets, along with the built wasm. Then:

```js
import { SoundEngine } from './music/runtime.mjs';

let engine = null;
// Browsers allow audio only after a user gesture: create the context inside one.
async function startMusic() {
  const ctx = new AudioContext();
  engine = new SoundEngine(ctx, score, {
    workletUrl: game.assets.url('music/synth-worklet.js'),
    wasmUrl: game.assets.url('music/adaptive_synth.wasm'),
  });
  await engine.init();      // falls back to Web Audio if the worklet or wasm fails
  await engine.start();
}

// Follow the game: the change lands at the next phrase boundary.
game.on('state:change', () => engine?.update({ layer: game.state.danger ? 'tense' : 'calm' }));
// One-shot cues.
engine?.effect('pick', { pan: -0.3, intensity: 0.8 });
// Player settings, each from 0 to 1.
engine?.set({ master: 0.8, music: 0.5, sfx: 0.7, reduced: false });

sdk.on('stage:close', () => engine?.pause());
sdk.on('dispose', () => engine?.dispose());
```

`engine.state()` reports which synth is playing (`wasm` or `webaudio`), the current
phase and layer, and any load error.

## Interface: waiting for the AI

Pass the host's generation phase to the engine:

```js
sdk.on('generation:phase', ({ phase }) => engine?.generation(phase));
engine?.generation(sdk.generation?.get().phase ?? 'idle');
```

The phases `preparing`, `summarizing`, `thinking` and `writing` count as waiting.

| Time waiting | What the music does |
|---|---|
| From the start | The phrase turns into a IV–ii–IV–V path. |
| After 15 seconds | The melody slows to half speed and a soft tick keeps time. |
| After 40 seconds | The music settles onto a pedal. |
| After 64 seconds | The pedal becomes a suspended chord on the tonic, one that leaves the question open. |

When the phase returns to `idle`, the next two bars play V–I, so the reply arrives on
a cadence.

## Limits

- The engine pauses when the page is hidden and resumes when it is shown again. It also
  pauses when the master volume, or both music and effects, are at 0.
- Under heavy load, the worklet switches once to a lower-quality synth.
- `dispose()` closes the AudioContext it was given.
