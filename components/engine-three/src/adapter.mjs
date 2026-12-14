// official/engine-three: a game loop, camera, picking and resource lifecycle for
// Three.js inside the sandbox stage. Three.js draws; the game core owns the state.
//
// Usage (the published dist/index.mjs bundles Three.js r187 with this adapter):
//   const { THREE, createThreeAdapter } = await import(assets.url('engine/three'));
//   const adapter = createThreeAdapter({ THREE, sdk, scene });
//   await adapter.mount(sdk.stage.el(), game);
//
// scene: {
//   create(ctx)                 // ctx.scene, ctx.camera, ctx.texture(key), ctx.audio(key)
//   update?(ctx, dt)            // seconds since the last frame, clamped to 0.1
//   onEvents?(ctx, events)
//   rebuild?(ctx, state)        // full redraw; default clears ctx.scene and calls create
//   pick?(ctx, hits, event)     // raycast hits under a tap; dispatch commands from here
// }

// The core reloads state after a conversation switch or rewind and then emits
// state:change with reason 'restore'; the adapter redraws on that, never on the raw switch.
const LIFECYCLE = ['stage:close', 'dispose'];
const MAX_DPR = 2;

export function createThreeAdapter({ THREE, sdk, scene, options = {} }) {
  if (!THREE || !THREE.WebGLRenderer) throw new TypeError('createThreeAdapter: THREE is required');
  if (!scene || typeof scene.create !== 'function') throw new TypeError('createThreeAdapter: scene.create is required');

  let renderer = null;
  let ctx = null;
  let game = null;
  let el = null;
  let mounted = 0;
  let paused = false;
  let lost = false;
  let last = 0;
  let muted = false;
  const cleanups = [];
  const textures = new Map();
  const audioBuffers = new Map();

  function size() { return { w: Math.max(1, el.clientWidth || 1), h: Math.max(1, el.clientHeight || 1) }; }

  function frame(now) {
    if (paused || lost || !ctx) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (scene.update) scene.update(ctx, dt);
    renderer.render(ctx.scene, ctx.camera);
  }

  function disposeScene(root) {
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v && v.isTexture && !textures.has(v.userData.hrKey)) v.dispose();
        m.dispose();
      }
    });
    root.clear();
  }

  function onStateChange(e) {
    if (e && e.reason === 'restore') adapter.rebuild(game.state);
    else adapter.onEvents(e && Array.isArray(e.events) ? e.events : [e]);
  }

  const adapter = {
    get renderer() { return renderer; },
    get muted() { return muted; },

    async mount(target, g, opts = {}) {
      if (renderer) adapter.unmount();
      el = target;
      game = g;
      const gen = ++mounted;
      const { w, h } = size();
      renderer = new THREE.WebGLRenderer({ antialias: true, ...(options.renderer || {}) });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
      renderer.setSize(w, h);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.touchAction = 'none';
      el.appendChild(renderer.domElement);

      const camera = new THREE.PerspectiveCamera(options.fov || 50, w / h, 0.1, 1000);
      const listener = new THREE.AudioListener();
      camera.add(listener);
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();

      ctx = {
        THREE,
        game,
        adapter,
        renderer,
        camera,
        listener,
        scene: new THREE.Scene(),
        dispatch: (name, args) => game.dispatch(name, args, { source: 'player' }),
        url: (key) => game.assets.url(key),
        // Image textures load through image elements with CORS, which keeps them usable in WebGL.
        texture(key) {
          if (textures.has(key)) return Promise.resolve(textures.get(key));
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin('anonymous');
          return loader.loadAsync(game.assets.url(key)).then((tex) => {
            tex.userData.hrKey = key;
            tex.colorSpace = THREE.SRGBColorSpace;
            textures.set(key, tex);
            return tex;
          });
        },
        // Audio is fetched and decoded once per key; play with new THREE.Audio(listener).setBuffer(buf).
        audio(key) {
          if (audioBuffers.has(key)) return Promise.resolve(audioBuffers.get(key));
          return new THREE.AudioLoader().loadAsync(game.assets.url(key)).then((buf) => { audioBuffers.set(key, buf); return buf; });
        },
      };

      await scene.create(ctx);
      if (gen !== mounted) return;
      camera.updateProjectionMatrix();
      last = 0;
      renderer.setAnimationLoop(frame);

      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => {
          if (!renderer || gen !== mounted) return;
          const s = size();
          renderer.setSize(s.w, s.h);
          camera.aspect = s.w / s.h;
          camera.updateProjectionMatrix();
        });
        ro.observe(el);
        cleanups.push(() => ro.disconnect());
      }

      const canvas = renderer.domElement;
      const onLost = (e) => { e.preventDefault(); lost = true; };
      const onRestored = () => { lost = false; last = 0; adapter.rebuild(game.state); };
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      cleanups.push(() => { canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored); });

      const onTap = (e) => {
        const ac = listener.context;
        if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
        if (!scene.pick || paused) return;
        const r = canvas.getBoundingClientRect();
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        scene.pick(ctx, raycaster.intersectObjects(ctx.scene.children, true), e);
      };
      canvas.addEventListener('pointerdown', onTap);
      cleanups.push(() => canvas.removeEventListener('pointerdown', onTap));

      const onVisibility = () => (document.hidden ? adapter.pause() : adapter.resume());
      document.addEventListener('visibilitychange', onVisibility);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));

      // Core → screen: one state:change per dispatch carries that dispatch's events.
      cleanups.push(game.on('state:change', onStateChange));

      if (sdk && typeof sdk.on === 'function') {
        for (const name of LIFECYCLE) {
          sdk.on(name, () => {
            if (gen !== mounted || !renderer) return;
            adapter.unmount();
          });
        }
      }
    },

    onEvents(events) { if (ctx && scene.onEvents) scene.onEvents(ctx, events); },

    rebuild(state) {
      if (!ctx) return;
      if (scene.rebuild) { scene.rebuild(ctx, state); return; }
      disposeScene(ctx.scene);
      Promise.resolve(scene.create(ctx)).catch(() => {});
    },

    pause() { paused = true; },
    resume() { if (!paused) return; paused = false; last = 0; },

    setMuted(value) {
      muted = !!value;
      if (ctx) ctx.listener.setMasterVolume(muted ? 0 : 1);
    },

    unmount() {
      mounted++;
      while (cleanups.length) try { cleanups.pop()(); } catch (e) { /* keep tearing down */ }
      if (renderer) {
        renderer.setAnimationLoop(null);
        if (ctx) disposeScene(ctx.scene);
        for (const tex of textures.values()) tex.dispose();
        textures.clear();
        audioBuffers.clear();
        renderer.dispose();
        renderer.domElement.remove();
      }
      renderer = null;
      ctx = null;
      paused = false;
      lost = false;
    },
  };

  return adapter;
}
