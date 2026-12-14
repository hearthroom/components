import { resumeDoor, createArchitect } from './src/paid.mjs';

import { dungeonScene } from './src/scene.mjs';
import { locale, t } from './src/copy.mjs';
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
  root.lang = locale;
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
      unmount: () => {ui?.leave();adapter?.unmount()},
      onNewGame: () => {
        if (!game.save.startNew() && !game.locked) barrier.offerRestore();
      },
      needs: ['contexts'],
    });
    await barrier.whenPlayable();
    const { THREE, createThreeAdapter } = await load('engine/'+engine);
    await barrier.whenPlayable();
    const scene = dungeonScene(
      (a) => ui.move(a),
      () => ui.draw(),
    );
    adapter = createThreeAdapter({ THREE, sdk, scene, options: { renderer: { alpha: true } } });
    ui = interfaceFor({ root, sdk, game, adapter, scene });
    // initial() already creates the tutorial. A second startNew() here would
    // invalidate the barrier's in-flight check for a forked conversation.
    await game.save.restore();
    await barrier.whenPlayable();
    await mount();
    barrier.mounted();
    const pending = barrier.restoreOffered ? null : await resumeDoor(game).catch(() => ({ rows: [] }));
    boot = false;
    await barrier.whenPlayable();
    ui.ready(pending, barrier.restoreOffered);
    sdk.on('dispose', () => {
      ui.dispose();
      barrier.dispose();
    });
  } catch {
    root.replaceChildren(style, document.createTextNode(t('load')));
  }
}
launch(window.sdk);
