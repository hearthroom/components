// Builds the library-hosted demo card for both engines and runs each card's launch
// rule in headless Chrome against a fake sandbox sdk (test/card/smoke.html).
// Needs a local Chrome (CHROME env var or the usual install path) and committed
// component and card files. Usage: node scripts/card-smoke.mjs
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const chrome = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: 'google-chrome',
}[process.platform]);

const work = await mkdtemp(path.join(tmpdir(), 'card-smoke-'));
const cards = ['phaser', 'three'].map((engine) => `harbor-${engine}-library`);
for (const card of cards) {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-demo-card.mjs'), '--engine', card.split('-')[1],
    '--hosting', 'library', '--out', path.join(work, card)], { stdio: 'ignore' });
}

const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = pathname === '/smoke.html' ? path.join(root, 'test/card/smoke.html') : path.join(work, pathname.replace(/^\/gh\//, '/'));
  if (!file.startsWith(work + path.sep) && pathname !== '/smoke.html') { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

let failed = false;
try {
  for (const card of cards) {
    const profile = await mkdtemp(path.join(tmpdir(), 'card-smoke-chrome-'));
    let dom = '';
    try {
      dom = await new Promise((resolve, reject) => execFile(chrome, [
        ...(process.env.CI ? ['--no-sandbox'] : []),
        '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
        '--user-data-dir=' + profile, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--virtual-time-budget=600000', '--dump-dom', `http://127.0.0.1:${server.address().port}/smoke.html?card=${card}`,
      ], { timeout: 240000, maxBuffer: 8 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
    } finally {
      await rm(profile, { recursive: true, force: true });
    }
    const text = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom)?.[1] ?? '';
    const out = text.startsWith('{') ? JSON.parse(text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : null;
    const steps = out ? out.steps.map((s) => s.step).join(',') : '';
    const forecast = out?.steps.find((s) => s.step === 'forecast');
    const runs = out ? out.calls.filter((c) => c.startsWith('run:')) : [];
    const ok = out && out.errors.length === 0 && steps === 'loaded,quote,forecast,left,resume-failed,resumed,checkpoint,reload,race-reopen,race-boot' &&
      forecast && !forecast.htmlInjected && runs.length === 1 && runs[0] === 'run:harbormaster:weather' && !out.calls.includes('send');
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${card} steps=${steps} runs=${runs.join('|')}`);
    if (!ok) console.log(out ? JSON.stringify(out) : 'page did not finish: ' + text.slice(0, 400));
  }
} finally {
  server.close();
  await rm(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
