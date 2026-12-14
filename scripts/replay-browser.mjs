// Runs test/replay/browser.html in headless Chrome and compares each engine's final
// state hash with the pinned Node result. Needs a local Chrome (CHROME env var or the
// usual install path). Usage: node scripts/replay-browser.mjs
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const expected = JSON.parse(await readFile(path.join(root, 'test/replay/harbor-expected.json'), 'utf8'));
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json' };
const chrome = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: 'google-chrome',
}[process.platform]);

const server = createServer(async (req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/test/replay/browser.html`;
const profile = await mkdtemp(path.join(tmpdir(), 'replay-chrome-'));

let dom = '';
try {
  dom = await new Promise((resolve, reject) => execFile(chrome, [
    ...(process.env.CI ? ['--no-sandbox'] : []),
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--user-data-dir=' + profile, '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--virtual-time-budget=30000', '--dump-dom', url,
  ], { timeout: 90000, maxBuffer: 8 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
} finally {
  server.close();
  await rm(profile, { recursive: true, force: true });
}

const text = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom)?.[1] ?? '';
if (!text.startsWith('{')) { console.log('FAIL page did not finish: ' + text); process.exit(1); }
const out = JSON.parse(text.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
let failed = out.errors.length > 0;
for (const r of out.results) {
  const ok = r.hash === expected.hash && JSON.stringify(r.outcomes) === JSON.stringify(expected.outcomes) &&
    r.canvas && !r.canvasAfterUnmount && r.events > 0;
  if (!ok) failed = true;
  if (!ok) console.log(JSON.stringify(r));
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.engine} hash=${r.hash} events=${r.events} canvas=${r.canvas} afterUnmount=${r.canvasAfterUnmount}`);
}
console.log(`node hash=${expected.hash}`);
if (out.results.length !== 2) failed = true;
for (const e of out.errors) console.log('error: ' + e);
process.exit(failed ? 1 : 0);
