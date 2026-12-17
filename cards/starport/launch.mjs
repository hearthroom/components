import { play } from './app.mjs';
import { STARPORT_UI, starportLocale } from './copy.mjs';

const manifest = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const engine = /*hr:engine*/'phaser'/*/hr:engine*/;
const sdk = window.sdk;
if (sdk?.stage) {
  const failed = (e) => {
    console.error('Starport Arena failed to start', e);
    const host = sdk.stage.el();
    if (host) host.textContent = STARPORT_UI[starportLocale(sdk.user?.get?.()?.locale)].loadFail ?? 'Could not load the game. Close and reopen it.';
  };
  if (engine === 'phaser') play(sdk, manifest).catch(failed);
  else failed();
}
