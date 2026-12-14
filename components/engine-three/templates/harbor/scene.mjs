// Minimal playable Three.js template: the same harbor game as a 3D board built from
// boxes, planes and image textures. Tap a neighbouring tile to sail; tap the dock to sell.
import { SIZE, DOCK, crateCells } from '../../../template-harbor/src/harbor.mjs';

const DIRS = [['n', 0, -1], ['s', 0, 1], ['e', 1, 0], ['w', -1, 0]];
const WATER = { calm: 0x1d4e6b, fog: 0x56616b, storm: 0x2b2440 };

export function harborScene({ waterKey = 'water', crateKey = 'crate', sfxKey = 'sfx-pick', autoStart = true } = {}) {
  let board = null;
  let pieces = null;
  let crateTex = null;
  let sfx = null;
  let bob = 0;
  let boat = null;

  const cx = (x) => x - (SIZE - 1) / 2;

  function drawPieces(ctx) {
    const { THREE } = ctx;
    const s = ctx.game.state;
    if (pieces) { ctx.scene.remove(pieces); pieces.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }
    pieces = new THREE.Group();
    board.material.color.setHex(WATER[s.weather] || WATER.calm);
    const dock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.9), new THREE.MeshLambertMaterial({ color: 0xc89b5a }));
    dock.position.set(cx(DOCK.x), 0.1, cx(DOCK.y));
    dock.userData.tile = { x: DOCK.x, y: DOCK.y };
    pieces.add(dock);
    for (const [x, y] of crateCells(s)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.MeshLambertMaterial({ color: 0xffffff, map: crateTex }));
      m.position.set(cx(x), 0.25, cx(y));
      m.userData.tile = { x, y };
      pieces.add(m);
    }
    boat = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 4), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }));
    boat.rotation.x = Math.PI / 2;
    boat.position.set(cx(s.boat.x), 0.35, cx(s.boat.y));
    boat.userData.tile = { x: s.boat.x, y: s.boat.y };
    pieces.add(boat);
    ctx.scene.add(pieces);
  }

  return {
    async create(ctx) {
      const { THREE, scene, camera } = ctx;
      if (autoStart && !ctx.game.state.started) ctx.game.dispatch('start', {}, { source: 'system' });
      const assets = ctx.game.assets.manifest().assets || {};
      crateTex = assets[crateKey] ? await ctx.texture(crateKey).catch(() => null) : null;
      if (assets[sfxKey]) ctx.audio(sfxKey).then((buf) => { sfx = new THREE.Audio(ctx.listener).setBuffer(buf); }, () => {});
      scene.background = new THREE.Color(0x0b1218);
      scene.add(new THREE.AmbientLight(0xffffff, 0.7));
      const sun = new THREE.DirectionalLight(0xffffff, 1.2);
      sun.position.set(3, 6, 4);
      scene.add(sun);
      const waterTex = assets[waterKey] ? await ctx.texture(waterKey).catch(() => null) : null;
      board = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshLambertMaterial({ color: WATER.calm, map: waterTex }));
      board.rotation.x = -Math.PI / 2;
      board.userData.board = true;
      scene.add(board);
      camera.position.set(0, 7, 6.5);
      camera.lookAt(0, 0, 0.4);
      drawPieces(ctx);
    },
    update(ctx, dt) {
      bob += dt;
      if (boat) boat.position.y = 0.35 + Math.sin(bob * 2) * 0.05;
    },
    onEvents(ctx, events) {
      if (sfx && events.some((e) => e.type === 'crate:picked')) { if (sfx.isPlaying) sfx.stop(); sfx.play(); }
      drawPieces(ctx);
    },
    rebuild(ctx) { drawPieces(ctx); },
    pick(ctx, hits) {
      const s = ctx.game.state;
      const hit = hits.find((h) => h.object.userData.tile || h.object.userData.board);
      if (!hit) return;
      const t = hit.object.userData.tile || { x: Math.round(hit.point.x + (SIZE - 1) / 2), y: Math.round(hit.point.z + (SIZE - 1) / 2) };
      if (t.x === s.boat.x && t.y === s.boat.y && t.x === DOCK.x && t.y === DOCK.y) { ctx.dispatch('dock', {}); return; }
      const d = DIRS.find(([, dx, dy]) => s.boat.x + dx === t.x && s.boat.y + dy === t.y);
      if (d) ctx.dispatch('move', { dir: d[0] });
    },
  };
}
