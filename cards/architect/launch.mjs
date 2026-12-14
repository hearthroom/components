import { resumeDoor, createArchitect } from './src/paid.mjs';

import { dungeonScene } from './src/scene.mjs';
import { t } from './src/copy.mjs';
import { interfaceFor } from './src/interface.mjs';
import { css } from './src/style.mjs';

// prettier-ignore
const manifest = /*hr:manifest*/{version:1,assets:{}} /*/hr:manifest*/;
// prettier-ignore
const engine = /*hr:engine*/'three'/*/hr:engine*/;
const load = (key) => import(new URL(manifest.assets[key].url, location.origin).href);
async function launch(sdk) {
  if (!sdk?.stage) return;
  sdk.stage.open('full');
  const container = sdk.stage.el();
  if (!container) return;
  const root = document.createElement('div');
  root.id = 'inversion';
  root.tabIndex = -1;
  container.replaceChildren(root);
  const style = document.createElement('style');
  style.textContent = css;
  root.append(style);
  try {
    const [{ createGame }, { createBarrier }] = await Promise.all([load('core'), load('barrier')]);
    const game = createArchitect(createGame, sdk, { assetManifest: manifest });
    let adapter,
      ui,
      boot = true;
    const mount = async () => {
      await adapter.mount(ui.host, game);
      if (!boot && sdk.stage.visible()) ui.enter();
    };
    const barrier = createBarrier({
      sdk,
      game,
      root,
      mount,
      unmount: () => adapter?.unmount(),
      needs: ['contexts'],
    });
    if (barrier.blocked) return;
    const { THREE, createThreeAdapter } = await load('engine/'+engine);
    if (barrier.blocked) return;
    const scene = dungeonScene(
      (a) => ui.move(a),
      () => ui.draw(),
    );
    adapter = createThreeAdapter({ THREE, sdk, scene, options: { renderer: { alpha: true } } });
    ui = interfaceFor({ root, sdk, game, adapter, scene });
    await game.save.restore();
    if (barrier.blocked) return;
    await mount();
    barrier.mounted();
    const pending = await resumeDoor(game, sdk).catch(() => ({ rows: [] }));
    boot = false;
    if (!barrier.blocked) ui.ready(pending);
    sdk.on('dispose', () => {
      ui.dispose();
      barrier.dispose();
    });
  } catch {
    root.replaceChildren(style, document.createTextNode(t('load')));
  }
}
launch(window.sdk);
