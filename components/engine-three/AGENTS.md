# Three.js adapter

dist/index.mjs is one ES module with Three.js r187 and the adapter. Load it from
the card's asset manifest and mount on the stage:

    const { THREE, createThreeAdapter } = await import(game.assets.url('engine/three'));
    sdk.stage.open('full');
    const adapter = createThreeAdapter({ THREE, sdk, scene });
    await adapter.mount(sdk.stage.el(), game);

- Use WebGLRenderer, geometry and image textures. Load textures with
  TextureLoader and audio with AudioLoader; take every URL from game.assets.url.
- Build meshes from game.state. Turn pointer picks into ctx.dispatch(name, args).
- onEvents receives the events of one command; rebuild runs after a restore
  (load, rewind, conversation switch). Redraw everything there.
- The adapter pauses on a hidden page and on webglcontextlost, rebuilds after the
  context returns, and disposes geometry, materials, textures and the renderer
  on stage:close and dispose.
- dist/templates/harbor.mjs is a playable template: it exports harborScene and
  the harbor game definition in one module.
