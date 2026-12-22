import { play } from './app.mjs';
import { LOAD_FAILED, wolfLocale } from './copy.mjs';

const manifest = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const engine = /*hr:engine*/'dom'/*/hr:engine*/;
const sdk = window.sdk;
if (sdk?.stage) {
  const failed = (e) => {
    console.error('Werewolf failed to start', e);
    const host = sdk.stage.el();
    if (host) host.textContent = LOAD_FAILED[wolfLocale(sdk.user?.get?.()?.locale)];
  };
  if (engine === 'dom') play(sdk, manifest).catch(failed);
  else failed();
}
