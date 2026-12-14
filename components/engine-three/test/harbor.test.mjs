import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGame } from '../../game-core/dist/index.mjs';
import { harbor, harborScene, SIZE } from '../templates/harbor/index.mjs';
import { SEED } from '../../../test/replay/harbor-log.mjs';

async function start() {
  const game = createGame(harbor, { on() {} }, { seed: SEED });
  const scene = harborScene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  const ctx = { THREE, camera, scene: new THREE.Scene(), game,
    dispatch: (name, args) => game.dispatch(name, args, { source: 'player' }) };
  await scene.create(ctx);
  game.on('state:change', e => scene.onEvents(ctx, e.events));
  return { game, scene, ctx, camera };
}

test('the entire grid clears the HUD in portrait and landscape after resize', async () => {
  const { scene, ctx, camera } = await start();
  for (const [w,h] of [[390, 844], [1440, 900], [390, 640], [844, 390]]) {
    camera.aspect = w / h;
    scene.resize?.(ctx, w, h);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (const x of [-SIZE/2, SIZE/2]) for (const z of [-SIZE/2, SIZE/2]) {
      const p = new THREE.Vector3(x, 0, z).project(camera);
      assert.ok(Math.abs(p.x) <= 0.98 && p.z < 1 && p.z > -1, 'board width ' + w);
      const y = (1 - p.y) * h / 2;
      assert.ok(y >= (w < 600 ? 88 : 52) && y <= h - 96, 'board height ' + h);
    }
  }
});

test('real ray hits, keyboard and returning to port all use the same game commands', async () => {
  const { scene, ctx, game, camera } = await start();
  camera.aspect = 390 / 844;
  scene.resize?.(ctx, 390, 844);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  function tap(x, y) {
    ctx.scene.updateMatrixWorld();
    const p = new THREE.Vector3(x - 2.5, 0, y - 2.5).project(camera);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(p, camera);
    scene.pick(ctx, ray.intersectObjects(ctx.scene.children, true));
    scene.update(ctx, 0.4);
  }
  tap(5, 5);
  assert.equal(game.state.fuel, 30);
  for (let y = 1; y <= 3; y++) tap(0, y);
  assert.equal(game.state.cargo, 1);
  for (let i = 0; i < 3; i++) scene.key(ctx, { key: 'ArrowUp', preventDefault() {} });
  tap(0, 0);
  assert.equal(game.state.coins, 2);
  assert.equal(game.state.fuel, 28);
});
