# Three.js adapter

Runs a Three.js scene on a game card's full-page stage, where the game fills the page. The game core keeps the
state; your scene builds meshes from it and turns taps into commands. The adapter
handles the renderer, camera, picking and every GPU resource. It frees them when the
player leaves, and rebuilds them if the browser drops the WebGL context.

`dist/index.mjs` is one module with Three.js r187 and the adapter. The package also
has a playable harbor template.

## When to use it

- Your game is 3D: geometry and image textures, a camera you control.
- You want Three.js, but you do not want to write the game loop, resize, pause,
  context loss and disposal yourself.

For 2D, use `official/engine-phaser`.

## Install

```sh
hearthroom component add official/engine-three --dir my-game
hearthroom media manifest my-game
```

This also installs `official/game-core`. The files land in
`assets/components/official/engine-three@<version>/`. Give `dist/index.mjs` a
short key such as `engine/three` in the asset manifest, so your code stays the
same when you update the component.

## Minimal example

```js
const { THREE, createThreeAdapter } = await import(url('engine/three'));

const scene = {
  async create(ctx) {
    ctx.camera.position.set(0, 8, 8);
    ctx.camera.lookAt(0, 0, 0);
    ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x335577, 2));
    const map = await ctx.texture('crate');            // a key from the asset manifest
    if (!ctx.active()) return;                          // the player left while it loaded
    ctx.box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map }));
    ctx.scene.add(ctx.box);
  },
  pick(ctx, hits) { if (hits.length) ctx.dispatch('open', {}); },
  onEvents(ctx, events) { for (const e of events) if (e.type === 'box:opened') ctx.box.rotation.y += 1; },
};

sdk.stage.open('full');
const adapter = createThreeAdapter({ THREE, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)` reads the card's asset manifest, as in the launch rule. `game` comes
from `createGame` in `official/game-core`.

## Interface

`createThreeAdapter({ THREE, sdk, scene, options })`

- `options.renderer` is passed to `WebGLRenderer`.
- `options.fov` sets the camera's field of view (default 50).

Your `scene` object:

| Hook | Called |
|---|---|
| `create(ctx)` | required: build the scene from `ctx.game.state` |
| `update(ctx, dt)` | every frame, with seconds since the last frame (at most 0.1) |
| `onEvents(ctx, events)` | with the events of one command |
| `rebuild(ctx, state)` | after a restore (load, rewind, chat switch). Without it, the adapter clears the scene and calls `create` again |
| `pick(ctx, hits, event)` | after a tap, with the raycast hits under it; dispatch commands here |
| `key(ctx, event)` | on a key press while the canvas has focus |
| `resize(ctx, width, height)` | when the stage size changes (CSS pixels) |
| `dispose(ctx)` | before teardown; free your own resources |

`ctx` gives you:
- `THREE`, `scene`, `camera`, `renderer`, `game` and `adapter`;
- `dispatch(name, args)`, which sends a player command;
- `url(key)`;
- `texture(key)`, which loads an image texture once;
- `audio(key)`, which decodes a sound the core preloaded;
- `active()`, which is false once this mount has ended.

The adapter has `mount(el, game)`, `unmount()`, `pause()`, `resume()`, `resize()`
and `setMuted(on)`.

## Limits

- Never change state inside the scene. Send a command instead, or a replay will
  not match what the player saw.
- The drawing buffer is capped at 2.4 million pixels and a device pixel ratio of 2.
  Keep phone scenes small. The harbor template stays under 24 draw calls and
  20,000 triangles.
- After anything asynchronous, check `ctx.active()` before you touch the scene.
- Call `adapter.resize()` after you change the layout, before taking input for a new
  turn.
- The adapter pauses on a hidden page and when the WebGL context is lost. It rebuilds
  when the context comes back. On `stage:close` and `dispose`, it frees geometry,
  materials, textures and the renderer.
- Closing the stage from your own button does not send `stage:close`. Use
  `official/game-barrier`'s close button, which runs the same cleanup.

`dist/templates/harbor.mjs` is a complete small game: it exports `harborScene`
and the harbor game definition. See `official/template-harbor`.
