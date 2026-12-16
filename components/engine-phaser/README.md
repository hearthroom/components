# Phaser 4 adapter

Runs a Phaser 4 scene on a game card's full-page stage, where the game fills the page. The game core keeps the
state; your scene only draws it and turns taps into commands. The adapter handles
Phaser's lifecycle for you: sizing, pausing, sound unlock, and teardown when the
player leaves the stage.

The package ships Phaser 4.3.0, the adapter, and a playable harbor template.

## When to use it

- Your game is 2D: sprites, tiles, simple physics, tweens.
- You want Phaser's loader, input and sound, but not its save system: progress
  lives in the game core, so it survives reloads, chat switches and rewinds.

For 3D, use `official/engine-three`. For a card made only of HTML buttons and
text, you need neither adapter.

## Install

```sh
hearthroom component add official/engine-phaser --dir my-game
hearthroom media manifest my-game
```

This also installs `official/game-core`. The files land in
`assets/components/official/engine-phaser@<version>/`. The asset manifest names
each file by its path. Give the two you load short keys, such as `engine/phaser`
for `dist/phaser.esm.min.js` and `engine/adapter` for `dist/index.mjs`. Your code
then stays the same when you update the component.

## Minimal example

```js
const Phaser = (await import(url('engine/phaser'))).default;
const { createPhaserAdapter } = await import(url('engine/adapter'));

const scene = {
  preload(ctx) { ctx.load('boat'); },              // a key from the asset manifest
  create(ctx) {
    const { boat } = ctx.game.state;
    ctx.sprite = ctx.scene.add.image(boat.x * 64, boat.y * 64, 'boat');
    ctx.scene.input.on('pointerdown', (p) => ctx.dispatch('move', { x: p.x, y: p.y }));
  },
  onEvents(ctx, events) {
    for (const e of events) if (e.type === 'boat:moved') ctx.sprite.setPosition(e.x * 64, e.y * 64);
  },
};

sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)` reads the card's asset manifest, as in the launch rule. `game` comes
from `createGame` in `official/game-core`.

## Interface

`createPhaserAdapter({ Phaser, sdk, scene, config })`

- `config` is merged into the Phaser game config (for example `backgroundColor`,
  or `scale.min`/`scale.max`). The adapter always uses resize mode and loads
  images with CORS.

Your `scene` object:

| Hook | Called |
|---|---|
| `create(ctx)` | required: build objects from `ctx.game.state` |
| `preload(ctx)` | before `create`; queue assets with `ctx.load(key)` |
| `update(ctx, time, delta)` | every frame while not paused |
| `onEvents(ctx, events)` | with the events of one command |
| `rebuild(ctx, state)` | after a restore (load, rewind, chat switch). Without it, the adapter clears the scene and calls `create` again |
| `snapshotTransient(ctx)` / `restoreTransient(ctx, data)` | to keep effects that are not part of the game state across a remount |

`ctx` gives you:
- `scene`, the Phaser scene;
- `Phaser`, `game` and `adapter`;
- `dispatch(name, args)`, which sends a player command;
- `url(key)`;
- `load(key, kind?)`, for an image, audio or JSON file from the manifest.

The adapter:

| Method | What it does |
|---|---|
| `mount(el, game)` | starts Phaser in `el` |
| `unmount()` | tears it down |
| `pause()` / `resume()` | stop and restart the game loop and sound |
| `resize()` | sizes the canvas to its container now |
| `setMuted(on)` | mutes or unmutes the sound |

## Limits

- Never change state inside the scene. Send a command instead, or a replay will
  not match what the player saw.
- Call `adapter.resize()` after you change the layout, before taking input for a new
  turn. Do not call Phaser's `scale.refresh()` yourself.
- The adapter pauses on a hidden page. It unlocks sound on the first tap and
  unmounts on `stage:close` and `dispose`.
- Closing the stage from your own button does not send `stage:close`. Use
  `official/game-barrier`'s close button, which runs the same cleanup.
- Load scripts and assets only through the asset manifest. The same card then
  works with library and GitHub hosting.

`dist/templates/harbor.mjs` is a complete small game: it exports `harborScene`
and the harbor game definition. See `official/template-harbor`.
