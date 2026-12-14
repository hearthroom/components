// Development only. No account, external network calls or real wallet.
import http from 'node:http';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || 19753);
const get = (file) => readFileSync(resolve(root, file), 'utf8');
const assets = new Map();
const bundle = async (code) =>
  (
    await build({
      stdin: { contents: code, resolveDir: root },
      format: 'esm',
      bundle: true,
      write: false,
      legalComments: 'inline',
    })
  ).outputFiles[0].text;
function prepare() {
  const rule = JSON.parse(get('build/card/rules.json')).rules[0].replace;
  const manifest = JSON.parse(get('build/card/assets/manifest.json'));
  for (const a of Object.values(manifest.assets)) {
    if(a.kind==='script')assets.set('/gh/'+a.path,get('build/card/assets/'+a.path));
  }
  return rule.replaceAll('"url":"assets/', '"url":"/gh/');
}
const fake = await bundle(`
 import {fixture} from './qa/sdk.mjs';
 const params=new URLSearchParams(location.search);
 const data=new Map(JSON.parse(sessionStorage.getItem('storage')||'[]'));
 const f=fixture(document.getElementById('stage'),params.get('mode'),data);
 f.sdk.user.get=()=>({locale:params.get('lang')||'zh-Hant'});
 for(const action of ['set','remove']){
   const run=f.sdk.save[action];f.sdk.save[action]=async(...args)=>{await run(...args);sessionStorage.setItem('storage',JSON.stringify([...data]))};
 }
 const run=f.sdk.context.run;
 f.sdk.context.run=async(...args)=>{try{return await run(...args)}finally{sessionStorage.setItem('storage',JSON.stringify([...data]))}};
 window.sdk=f.sdk;window.fixture=f;
 document.onkeydown=e=>{if(e.key==='Escape') {f.sdk.stage.close()}};
`);
const launch = prepare();
const doc =
  '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>本機合成測試 · 四扇門</title><style>body{margin:0}#stage{height:100dvh;width:100vw}footer{padding:15px}</style><body data-chat="root"><div id="stage"></div><footer data-chat="composer">本機合成測試 · 無實際扣款</footer><script type="module">' +
  fake +
  '</script>' +
  launch +
  '</body></html>';
http
  .createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    res.setHeader('Cache-Control', 'no-store');
    if (path === '/') {
      res.setHeader('Content-Type', 'text/html;charset=utf-8');
      res.end(doc);
    } else if (assets.has(path)) {
      res.setHeader('Content-Type', 'text/javascript;charset=utf-8');
      res.end(assets.get(path));
    } else {
      res.statusCode = path === '/favicon.ico' ? 204 : 404;
      res.end();
    }
  })
  .listen(port, '127.0.0.1', () => console.log('Local synthetic card', port));
