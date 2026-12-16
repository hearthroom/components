# Game core

Game core runs the rules of a Hearthroom sandbox game. Give it an initial state and commands such as collecting a token or ending a turn. It validates each move, changes the JSON state, and tells your interface what happened.

## When to use it

Use it when buttons, keyboard input, and valid model tool calls need to follow the same rules. You can replay a reported move from the same starting state and seed, which helps you check whether a bug came from the rules or the display. Your card provides the interface, either directly in the DOM or with an engine adapter.

## Install in a card

Sign in with an account that can read the component catalog. Check your CLI build with `hearthroom component add --help`. From the parent of your sandbox card folder, use these commands. Replace `my-game` with your folder name.

```sh
hearthroom component add official/game-core --dir my-game
hearthroom component verify my-game
```

The CLI records the selected version and installed folder in `hearthroom.lock.json`. Keep that file with the card so others can use the same component version.

## Try one move

Use Node.js 24 or later. Save this as `my-game/demo-counter.mjs`. An empty SDK object is enough to test this local rule without a model call.

```js
import { readFile } from 'node:fs/promises';

const lockUrl = new URL('./hearthroom.lock.json', import.meta.url);
const { components } = JSON.parse(await readFile(lockUrl, 'utf8'));
const core = components.find(({ id }) => id === 'official/game-core');
if (!core) throw new Error('Install official/game-core first.');

const { createGame } = await import(new URL(`${core.dir}/dist/index.mjs`, import.meta.url));
const game = createGame({
  id: 'demo-counter',
  saveVersion: 1,
  initial: () => ({ tokens: 0 }),
  commands: {
    collect: {
      description: 'Collect one token',
      schema: { type: 'object', additionalProperties: false },
      apply(state) {
        state.tokens += 1;
        return [{ type: 'token:collected' }];
      },
    },
  },
}, {}, { seed: 'counter-demo' });

const move = game.dispatch('collect', {});
if (!move.ok) throw new Error(move.error);
console.log(game.state.tokens); // 1
```

Run the file to see `1`.

```sh
node my-game/demo-counter.mjs
```

## Connect it to your card

The sandbox gives the card's launch function an SDK. The card build supplies the asset manifest used to look up file URLs. Pass both to `createGame(definition, sdk, { assetManifest })`. [Harbor launch example](../../cards/harbor/launch.mjs)

Use `game.on('state:change', () => render(game.state))` to redraw after a move or restore. If the game uses saves, resume play when `await game.save.restore()` returns `true`. When the player confirms a new game, call `game.save.startNew()` and enable input only if it returns `true`.

| Interface | Use it to |
| --- | --- |
| `game.dispatch(name, args)`, `game.state` | Apply a validated move and read the resulting state. |
| `game.log()`, `game.replay(log)`, `hashState(state)` | Reproduce a sequence from the same starting point and compare states. The replay returns a state you can inspect. |
| `game.turn.plan(steps)`, `game.turn.run(quote, { maxCharge })` | Show the estimated cost and maximum in credits, then run after the player confirms. The maximum includes any configured repair attempts. |
| `game.save.restore()`, `game.save.checkpoint()` | Load progress for the active conversation or save a checkpoint. |
| `game.assets.url(key)`, `game.assets.preload(group)` | Resolve a declared asset or preload a group from the manifest. |

## Limits to plan for

- Keep state and command arguments JSON-compatible. Draw randomness from `ctx.rng` inside command handlers so replay can reproduce the move.
- Paid turns require a working save store and verified progress in the active conversation, plus the SDK capability used by the step. When delivery is unclear, keep the turn pending. Connect `game.turn.resume({ manual: true })` to a player action that checks the original operation.
- Keep secrets out of model inputs. Steps with hidden game state can set `replay: 'none'` and pass only the information the model needs.
- Save storage is limited. If the core cannot verify progress or finds newer progress, use `game.locked` to ask the player to reload the page or leave and reopen the card.

See the integration guide and TypeScript contract for startup, paid turns, and save recovery. [Integration guide](./AGENTS.md) · [TypeScript contract](../../contracts/game.d.ts)
