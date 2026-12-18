import { play } from './app.mjs';
import { ROULETTE_UI, rouletteLocale } from './copy.mjs';

const manifest = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const engine = /*hr:engine*/'dom'/*/hr:engine*/;
const sdk = window.sdk;
if (sdk?.stage) {
  const failed = (e) => {
    console.error('AI Roulette failed to start', e);
    const host = sdk.stage.el();
    if (host) host.textContent = ROULETTE_UI[rouletteLocale(sdk.user?.get?.()?.locale)].loadFail;
  };
  if (engine === 'dom') play(sdk, manifest).catch(failed);
  else failed();
}
