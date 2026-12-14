import { language, forLocale } from './cases.mjs';
import { play } from './app.mjs';

const manifest = /*hr:manifest*/{ version: 1, assets: {} }/*/hr:manifest*/;
const engine = /*hr:engine*/'phaser'/*/hr:engine*/;
const sdk = window.sdk;
if (sdk?.stage) {
  const failed = () => {
    const host = sdk.stage.el();
    if (host) host.textContent = forLocale(language(sdk.user?.get()?.locale)).ui.loadFail;
  };
  if (engine === 'phaser') play(sdk, manifest).catch(failed);
  else failed();
}
