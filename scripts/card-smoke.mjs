// Builds the library-hosted game template card for both engines and runs each card's launch
// rule in headless Chrome against a fake sandbox sdk (test/card/smoke.html), then runs
// the published game-barrier file through its cases (test/barrier/barrier.html).
// Needs a local Chrome (CHROME env var or the usual install path) and committed
// component and card files. Usage: node scripts/card-smoke.mjs
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const communityRoot = process.env.HEARTHROOM_COMMUNITY_COMPONENTS_DIR || path.resolve(root, '..', 'components-community');
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const chrome = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: 'google-chrome',
}[process.platform]);

const work = await mkdtemp(path.join(tmpdir(), 'card-smoke-'));
// --barrier-only skips the card builds while working on the barrier.
const cards = process.argv.includes('--barrier-only') ? [] : ['phaser', 'three'].map((engine) => `harbor-${engine}-library`);
for (const card of cards) {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-demo-card.mjs'), '--engine', card.split('-')[1],
    '--hosting', 'library', '--out', path.join(work, card)], { stdio: 'ignore' });
}

const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const fixed = {
    '/smoke.html': path.join(root, 'test/card/smoke.html'),
    '/barrier.html': path.join(root, 'test/barrier/barrier.html'),
    '/barrier/index.mjs': path.join(communityRoot, 'components/game-barrier/dist/index.mjs'),
    '/phaser-resize.html': path.join(root, 'test/engine/phaser-resize.html'),
    '/engine-phaser/index.mjs': path.join(root, 'components/engine-phaser/dist/index.mjs'),
    '/engine-phaser/phaser.esm.min.js': path.join(root, 'components/engine-phaser/dist/phaser.esm.min.js'),
    '/real-core.html': path.join(root, 'test/barrier/real-core.html'),
    '/game-core/index.mjs': path.join(root, 'components/game-core/dist/index.mjs'),
    '/fixture.mjs': path.join(root, 'components/game-core/conformance/fixture.mjs'),
  }[pathname];
  const file = fixed || path.join(work, pathname.replace(/^\/gh\//, '/'));
  if (!fixed && !file.startsWith(work + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

async function page(pathAndQuery) {
  const profile = await mkdtemp(path.join(tmpdir(), 'card-smoke-chrome-'));
  let dom = '';
  try {
    dom = await new Promise((resolve, reject) => execFile(chrome, [
      ...(process.env.CI ? ['--no-sandbox'] : []),
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--user-data-dir=' + profile, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
      '--virtual-time-budget=600000', '--dump-dom', `http://127.0.0.1:${server.address().port}${pathAndQuery}`,
    ], { timeout: 240000, maxBuffer: 8 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout))));
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
  const text = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom)?.[1] ?? '';
  return { text, out: text.startsWith('{') ? JSON.parse(text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')) : null };
}

let failed = false;
try {
  const barrier = await page('/barrier.html');
  const bad = barrier.out ? barrier.out.cases.filter((c) => !c.ok) : null;
  if (!barrier.out || bad.length || barrier.out.cases.length === 0) failed = true;
  console.log(`${barrier.out && !bad.length ? 'ok  ' : 'FAIL'} game-barrier cases=${barrier.out ? barrier.out.cases.length : 0}`);
  if (!barrier.out) console.log('page did not finish: ' + barrier.text.slice(0, 400));
  else for (const c of bad) console.log(`  ${c.name}: ${c.error}`);

  const real = await page('/real-core.html');
  const badReal = real.out ? real.out.cases.filter((c) => !c.ok) : null;
  if (!real.out || badReal.length || real.out.cases.length === 0) failed = true;
  console.log(`${real.out && !badReal.length ? 'ok  ' : 'FAIL'} game-barrier with game-core cases=${real.out ? real.out.cases.length : 0}`);
  if (!real.out) console.log('page did not finish: ' + real.text.slice(0, 400));
  else for (const c of badReal) console.log(`  ${c.name}: ${c.error}`);

  const resize = await page('/phaser-resize.html');
  const badResize = resize.out ? resize.out.cases.filter((c) => !c.ok) : null;
  if (!resize.out || badResize.length || resize.out.cases.length === 0) failed = true;
  console.log(`${resize.out && !badResize.length ? 'ok  ' : 'FAIL'} engine-phaser resize cases=${resize.out ? resize.out.cases.length : 0}`);
  if (!resize.out) console.log('page did not finish: ' + resize.text.slice(0, 400));
  else for (const c of badResize) console.log(`  ${c.name}: ${c.error}`);

  for (const card of cards) {
    const { text, out } = await page(`/smoke.html?card=${card}`);
    const steps = out ? out.steps.map((s) => s.step).join(',') : '';
    const forecast = out?.steps.find((s) => s.step === 'forecast');
    const runs = out ? out.calls.filter((c) => c.startsWith('run:')) : [];
    const ok = out && out.errors.length === 0 && steps === 'loaded,forecast,left,resume-failed,resumed,closed-by-button,checkpoint,reload,race-reopen,race-boot' &&
      forecast && !forecast.htmlInjected && runs.length === 1 && runs[0] === 'run:harbormaster:weather' && !out.calls.includes('send');
    if (!ok) failed = true;
    // decodes=started/done/failed: whether this browser finished decoding the card's audio.
    const decodes = out?.decodes ? ` decodes=${out.decodes.started}/${out.decodes.done}/${out.decodes.failed}` : '';
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${card} steps=${steps} runs=${runs.join('|')}${decodes}`);
    if (!ok) console.log(out ? JSON.stringify(out) : 'page did not finish: ' + text.slice(0, 400));
  }
  // A site without contexts: the harbor shows the barrier's panel and loads nothing else.
  if (cards.length) {
    const { text, out } = await page(`/smoke.html?card=${cards[0]}&contexts=0`);
    const ok = out && out.errors.length === 0 && out.steps.map((s) => s.step).join(',') === 'blocked';
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${cards[0]} without contexts steps=${out ? out.steps.map((s) => s.step).join(',') : ''}`);
    if (!ok) console.log(out ? JSON.stringify(out) : 'page did not finish: ' + text.slice(0, 400));
  }
} finally {
  server.close();
  await rm(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
