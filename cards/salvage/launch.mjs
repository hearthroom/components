import { play } from './app.mjs';
const manifest=/*hr:manifest*/{version:1,assets:{}}/*/hr:manifest*/;
const sdk=window.sdk;
if(sdk?.stage) play(sdk,manifest).catch(()=>{
  const host=sdk.stage.el();
  if(host)host.textContent='遊戲載入失敗。請確認連線，再重新整理頁面。';
});
