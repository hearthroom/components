# Chat skill checks and visual dice roller

`official/chat-check-roll` brings real deterministic TRPG skill checks (`d20`, `d100` CoC, `2d6` PbtA, and opposed/custom tables) to text-adventure cards. Code resolves the roll behind a built-in hidden-DC firewall, plays a crisp dice animation, and sends only the verified outcome line to the AI so the model narrates real consequences without fudging.

## How to ask your AI agent to use it

- "Install `official/chat-check-roll` into my investigation card so lockpicking and sanity checks roll real d100 dice with hidden difficulty and send only the verified result to the narrator."
- "Use `official/chat-check-roll` with `official/sfx-synth` and `official/game-juice` so critical successes flash gold with a fanfare and critical failures shake the card."

## When to use / When to skip

- **Use it** when your chat adventure or TRPG card needs visual dice checks (`d20`, `d100`, `2d6`, or opposed tables), advantage/disadvantage, or a hidden-DC firewall that keeps secret difficulty and untriggered traps out of prompts and replay logs.
- **Skip it** if you only need headless RNG math (weighted drops, pity rolls, card decks, raw dice formulas) with no UI card — use `official/game-rng-kit` directly.

## Install and minimal example

```sh
hearthroom component add official/chat-check-roll --dir my-card
hearthroom media manifest my-card
```

```js
const { createCheckRoller } = await import(url('chat-check-roll'));

const roller = createCheckRoller({
  seed: 'antiques-night-1',
  sdk,
  sfx,   // optional: official/sfx-synth
  juice, // optional: official/game-juice
});

roller.mount(container, {
  label: 'Lockpicking',
  system: 'd20',
  stat: 3,
  statLabel: 'DEX',
  modifiers: [{ label: 'Rusted pick', value: -1 }],
  dc: 14,
  firewall: true,
  triggers: {
    success: { effect: 'The lock clicks open' },
    failure: { effect: 'Trap not triggered' },
    critFailure: { effect: 'Needle trap springs', stateDelta: { hp: -4 } },
  },
}, {
  onRoll: ({ internal }) => applyLocalState(internal.stateDelta),
});
```

## Supported check systems and API

| System | Rules included |
|---|---|
| `d20` | 1d20, advantage (`2d20kh1`), disadvantage (`2d20kl1`), natural 20/1 criticals, optional `partialMargin`. |
| `d100` | CoC 7e roll-under, regular/hard/extreme thresholds, bonus/penalty tens dice (`0..3`), `<50` fumble at `96–100` and `>=50` at `100`. |
| `2d6` | PbtA bands (`6-` / `7–9` / `10+`), advantage (`3d6kh2`), disadvantage (`3d6kl2`), optional `12+` / `2` criticals. |
| `opposed` | Contested roll against a hidden opponent (`opponentExpr` + `opponentStat`) or a custom outcome `table`. |

- `resolveCheck(spec, { rng?, seed?, locale?, copy? })` — pure deterministic check engine returning `{ publicResult, promptText, internal }`.
- `formatCheckPrompt(resolution, { locale?, copy?, marginMode? })` — five-language prompt formatter (`'exact' | 'band' | 'none'`).
- `mountCheckCard(options)` — renders the themed, reduced-motion-safe dice card (`--chat-*` variables, five locales, synchronous `sdk.message.send` on click).
- `createCheckRoller(options)` — manages one deterministic RNG stream, public-only check history, and mounted cards.

## Privacy and anti-leak boundaries

- With `firewall: true` (the default), hidden `dc`, `threshold`, `opponentStat`, custom `table`, and untriggered `triggers` stay strictly inside `internal` and never enter `publicResult`, replay state, or `promptText`.
- Never reads private card definitions or lorebooks; makes zero AI calls of its own.
