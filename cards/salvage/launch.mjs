import {language,forLocale} from './cases.mjs';
import { play } from './app.mjs';
const manifest=/*hr:manifest*/{version:1,assets:{}}/*/hr:manifest*/;
const sdk=window.sdk;
if(sdk?.stage) play(sdk,manifest).catch(()=>{
  const host=sdk.stage.el();
  if(host)host.textContent=forLocale(language(sdk.user?.get()?.locale)).ui.loadFail;
});
