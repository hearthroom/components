# Harbor template

A small, complete game for the game core. The player sails a boat on a 6×6 grid,
picks up crates, sells them at the dock, and wins at 10 coins before the fuel runs
out. Once per leg, an AI harbormaster decides the weather.

It is meant to be read and copied. In a short file, it shows commands, events,
a seeded random spawn, an AI step whose answer is checked like any other command,
and a rule that takes over when the AI gives no valid answer.

## When to use it

- You are making your first game card and want a working starting point.
- You want to see how an AI call fits into a turn without letting the game wait on it.
- You are testing a site, adapter or publishing pipeline and need a short game that
  exercises saves, restores and a paid step.

## Install

```sh
hearthroom component add official/template-harbor --dir my-game
hearthroom media manifest my-game
```

This also installs `official/game-core`. For a scene, also add
`official/engine-phaser` or `official/engine-three`. Each ships
`dist/templates/harbor.mjs`, which has this game and a scene for it in one module.

The harbormaster needs a model context and a tool:
- copy `templates/contexts/harbormaster.json` and its preset into the card's `contexts/`;
- add the tool in `templates/tools.json` to `tools` in `card.json`.

## Minimal example

```js
const { createGame } = await import(url('core'));
const { harbor, harborScene } = await import(url('engine/harbor'));   // dist/templates/harbor.mjs
const { createPhaserAdapter } = await import(url('engine/adapter'));
const Phaser = (await import(url('engine/phaser'))).default;

const game = createGame(harbor, sdk, { assetManifest: MANIFEST });
await game.save.restore();          // the scene starts a new game when there is none
sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate' }) });
await adapter.mount(sdk.stage.el(), game);
```

For a full launch rule with the status line, the paid forecast step and the
barrier, see `cards/harbor/launch.mjs` in this repository.

## Interface

`dist/harbor.mjs` exports:
- `harbor`, the game definition;
- `SIZE`, `DOCK` and `GOAL`;
- `crateCells(state)`.

| Command | Source | Effect |
|---|---|---|
| `start` | system | a fresh board: boat at the dock, 30 fuel, crates |
| `move` | player | `{ dir: 'n' \| 's' \| 'e' \| 'w' }`: one step. It costs 1 fuel, or 2 in a storm. In fog the boat carries at most two crates |
| `dock` | player | sell the cargo at the dock (double price in calm weather) and refuel by 4 |
| `weather` | model or system | `{ kind: 'calm' \| 'fog' \| 'storm', line? }`: the weather for the next leg, with an optional line from the harbormaster |

The game emits these events:

| Event | When |
|---|---|
| `harbor:started` | a new board is ready |
| `boat:moved` | the boat moved one cell |
| `crate:picked` | the boat picked up a crate |
| `cargo:sold` | the cargo was sold at the dock |
| `harbor:over` | the game was won or lost |
| `weather:changed` | the weather for the next leg changed |

The forecast step asks the `harbormaster` context to call the `weather` tool. The tool
schema is the `weather` command's schema, so the core checks the model's call like any
other command.

## Limits

- The forecast is a paid model call. Show its cost before running it. The template
  never charges on its own.
- When the model gives no valid call, a rule rotates the weather by coins. The game
  never waits on the model.
- The game needs the `contexts` capability. On a site without it,
  `official/game-barrier` shows the "can't play here" panel.
- The text in the example launch rule is English and Traditional Chinese
  placeholder copy. Write your own for a real card.
