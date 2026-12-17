# Deterministic RNG, dice, decks, and daily seeds

`official/game-rng-kit` adds reproducible loot tables, soft and hard pity rolls, RPG dice formulas, auto-reshuffling card decks, and UTC daily challenge seeds to any Hearthroom game or chat card. Every result replays identically from the same seed, so reloading never changes a player's hand or drop.

## How to ask your AI agent to use it

- "Install `official/game-rng-kit` into my card and use it for three-choice weighted skill upgrades with a 10-roll guarantee for rare skills."
- "Use `official/game-rng-kit` to manage my draw, hand, discard, and exhaust piles so reloading the page keeps the exact same hand."

## When to use / When to skip

- **Use it** when you need deterministic weighted drops, pity counters, dice expressions (`2d6+3`, `2d20kh1`, `4d6dl1`), card piles, or a shared daily challenge seed.
- **Skip it** if you want a visual dice-rolling check card with hidden difficulty for chat adventures — install `official/chat-check-roll` instead (it builds on this kit).

## Install and minimal example

```sh
hearthroom component add official/game-rng-kit --dir my-game
hearthroom media manifest my-game
```

```js
const { weightedPick, rollDice, pityRoll, createDeck, drawCards, dailySeed } =
  await import(game.assets.url('game-rng-kit'));

// Inside a game-core command (reuses ctx.rng for exact replays):
const check = rollDice(rng, '2d6+3');
const drop = weightedPick(rng, [
  { item: 'potion', weight: 70 },
  { item: 'relic', weight: 30 },
]);
const pity = pityRoll(rng, { baseRate: 0.05, streak: draft.streak, softPityAt: 7, hardPityAt: 10 });
draft.streak = pity.nextStreak;

const deck = createDeck(['strike', 'guard', 'spark', 'focus'], rng);
const { drawn, reshuffled } = drawCards(deck, 3, rng);
const todaySeed = dailySeed(); // e.g. 'daily:2026-12-17'
```

## API reference

| Function | Returns | Purpose |
|---|---|---|
| `createSeededRng(seed)` | `{ next(), int(maxExclusive) }` | Standalone FNV-1a + mulberry32 RNG matching `official/game-core`. |
| `forkSeed(baseSeed, salt)` | `string` | Collision-free hashed sub-seed for independent subsystems. |
| `dailySeed(utcDateStr?)` | `string` | Globally matching UTC daily seed (`'daily:YYYY-MM-DD'`). |
| `weightedPick(rng, items)` | `T` | Weighted pick from `{ item, weight }[]` (zero-weight entries are skipped). |
| `shuffle(rng, list)` | `T[]` | Non-mutating Fisher-Yates shuffle. |
| `sample(rng, list, count)` | `T[]` | Pick `count` unique items without replacement. |
| `parseDiceExpr(expr)` | `{ expr, terms, modifier }` | Validate dice notation without advancing `rng`. |
| `rollDice(rng, expr)` | `{ total, rolls, kept, dropped, modifier, expr }` | Roll RPG formulas (`d20`, `2d6+3`, `2d20kh1`, `2d20kl1`, `4d6dl1`, `1d8+1d4-1`). |
| `pityRoll(rng, opts)` | `{ hit, nextStreak, rate }` | Soft-pity ramp with guaranteed hit at `hardPityAt`. |
| `createDeck(cards, rng?)` | `{ draw, hand, discard, exhaust }` | Create a pure-JSON deck state. |
| `drawCards(deck, count, rng)` | `{ drawn, reshuffled }` | Draw into `hand`, automatically reshuffling `discard` into `draw`. |
| `discardCard(deck, index, exhaust?)` | `T \| null` | Move a card from `hand` to `discard` or `exhaust`. |

Zero external dependencies, zero AI calls, and never reads private card definitions or lorebooks.
