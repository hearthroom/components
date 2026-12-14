// Builds the harbor demo card folder for one engine and one hosting choice from
// cards/harbor and the components at this repository's HEAD commit. The component
// files must be committed: the lock pins HEAD and the manifest hash comes from it.
// Usage: node scripts/build-demo-card.mjs --engine phaser|three --hosting library|github
//          [--repo owner/repo --ref main --root assets] --out <dir>
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import Ajv from 'ajv';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const at = (...p) => path.join(root, ...p);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
const json = (value) => JSON.stringify(value, null, 2) + '\n';

const { values: opts } = parseArgs({ options: {
  engine: { type: 'string' }, hosting: { type: 'string' }, out: { type: 'string' },
  repo: { type: 'string' }, ref: { type: 'string', default: 'main' }, root: { type: 'string', default: 'assets' },
} });
if (!['phaser', 'three'].includes(opts.engine)) throw new Error('--engine must be phaser or three');
if (!['library', 'github'].includes(opts.hosting)) throw new Error('--hosting must be library or github');
if (!opts.out) throw new Error('--out is required');
if (opts.hosting === 'github' && !opts.repo) throw new Error('--repo is required for GitHub hosting');

const SOURCE = 'github:hearthroom/components';
const ENGINE_DIR = `components/engine-${opts.engine}`;
const COMPONENTS = ['components/game-core', ENGINE_DIR];
const dirty = git('status', '--porcelain', '--', ...COMPONENTS, 'cards/harbor').trim();
if (dirty) throw new Error('Commit the component and card files first:\n' + dirty);
const commit = git('rev-parse', 'HEAD').trim();

const out = path.resolve(opts.out);
// Rebuild in place but keep the CLI sync state, so the next push updates the same card.
await mkdir(out, { recursive: true });
for (const entry of await readdir(out)) {
  if (entry !== '.hearthroom') await rm(path.join(out, entry), { recursive: true, force: true });
}
await mkdir(path.join(out, 'assets'), { recursive: true });

// Asset keys the launch rule and the template scenes read.
const KEYS = {
  phaser: { core: ['components/game-core', 'dist/index.mjs'], template: [ENGINE_DIR, 'dist/templates/harbor.mjs'],
    'engine/phaser': [ENGINE_DIR, 'dist/phaser.esm.min.js'], 'engine/adapter': [ENGINE_DIR, 'dist/index.mjs'] },
  three: { core: ['components/game-core', 'dist/index.mjs'], template: [ENGINE_DIR, 'dist/templates/harbor.mjs'],
    'engine/three': [ENGINE_DIR, 'dist/index.mjs'] },
}[opts.engine];
const ART = {
  phaser: { boat: 'boat.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
  three: { water: 'water.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
}[opts.engine];

const lock = { lock: 1, components: [], hosting: opts.hosting === 'library'
  ? { assets: 'library', github: null }
  : { assets: 'github', github: { repo: opts.repo, ref: opts.ref, root: opts.root } } };
const dirs = {};
for (const dir of COMPONENTS) {
  const manifestText = git('show', `${commit}:${dir}/component.json`);
  const manifest = JSON.parse(manifestText);
  const name = manifest.id.split('/')[1];
  const cardDir = `assets/components/official/${name}@${manifest.version}`;
  dirs[dir] = cardDir;
  for (const f of manifest.files) {
    await mkdir(path.dirname(path.join(out, cardDir, f.path)), { recursive: true });
    await cp(at(dir, f.path), path.join(out, cardDir, f.path));
  }
  lock.components.push({
    id: manifest.id, version: manifest.version, source: SOURCE, commit,
    manifestSha256: sha256(Buffer.from(manifestText)), dir: cardDir,
    files: manifest.files.map((f) => ({ path: f.path, sha256: f.sha256 })),
  });
}

const assets = {};
const add = async (key, relative, group, kind) => {
  const bytes = await readFile(path.join(out, relative));
  assets[key] = { path: relative.replace(/^assets\//, ''), bytes: bytes.length, sha256: sha256(bytes), group, kind, aiGenerated: false };
};
for (const [key, [dir, file]] of Object.entries(KEYS)) await add(key, `${dirs[dir]}/${file}`, 'boot', 'script');
await mkdir(path.join(out, 'assets/art'), { recursive: true });
for (const [key, file] of Object.entries(ART)) {
  await cp(at('cards/harbor/art', file), path.join(out, 'assets/art', file));
  // Three preloads each art asset on its own, so a sound that cannot load before
  // the first tap (iOS) does not fail the textures with it.
  const group = opts.engine === 'three' ? key : 'art';
  await add(key, `assets/art/${file}`, group, file.endsWith('.mp3') ? 'audio' : 'image');
}
const assetManifest = { version: 1, assets };

// Library hosting: push uploads every relative asset path in the rules and rewrites
// it to the library URL. GitHub hosting: push writes signed /gh/ URLs instead.
const bootManifest = opts.hosting === 'library'
  ? { version: 1, assets: Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, { ...v, url: 'assets/' + v.path }])) }
  : assetManifest;
const launch = (await readFile(at('cards/harbor/launch.mjs'), 'utf8'))
  .replace(/\/\*hr:manifest\*\/[\s\S]*?\/\*\/hr:manifest\*\//, () => `/*hr:manifest*/${JSON.stringify(bootManifest)}/*/hr:manifest*/`)
  .replace(/\/\*hr:engine\*\/[\s\S]*?\/\*\/hr:engine\*\//, () => `/*hr:engine*/${JSON.stringify(opts.engine)}/*/hr:engine*/`);
if (launch.includes('</script')) throw new Error('launch.mjs must not contain a closing script tag');

const card = JSON.parse(await readFile(at('cards/harbor/card.json'), 'utf8'));
card.game.engine = opts.engine;
card.hosting = lock.hosting.assets === 'library' ? { assets: 'library' } : { assets: 'github', github: lock.hosting.github };
card.tools = JSON.parse(await readFile(at('components/template-harbor/templates/tools.json'), 'utf8'));
if (opts.engine === 'three') {
  card.name = card.name.replace('（技術測試）', '（3D 技術測試）');
  card.game.tags.push(4191); // 3D, after the shared gameplay tags.
} else {
  card.game.tags.push(3871); // 2D, after the shared gameplay tags.
}

await mkdir(path.join(out, 'contexts'), { recursive: true });
for (const file of ['harbormaster.json', 'harbormaster.preset.json']) {
  await cp(at('components/template-harbor/templates/contexts', file), path.join(out, 'contexts', file));
}
for (const file of ['definition.md', 'welcome.md']) await cp(at('cards/harbor', file), path.join(out, file));
await writeFile(path.join(out, 'card.json'), json(card));
await writeFile(path.join(out, 'hearthroom.lock.json'), json(lock));
await writeFile(path.join(out, 'assets/manifest.json'), json(assetManifest));
await writeFile(path.join(out, 'rules.json'), json({
  rules: [{ id: 'game-launch', name: '遊戲啟動', find: '⟦hearthroom-game-launch⟧', replace: `<script type="module">\n${launch}</script>`, enabled: true }],
  mountTrigger: '', pageMode: 'sandbox', cardFormat: 'tavern',
}));

// The written files must pass the shared contracts.
const ajv = new Ajv({ allErrors: true });
for (const name of ['shared', 'hearthroom.lock', 'assets-manifest', 'card']) {
  ajv.addSchema(JSON.parse(await readFile(at(`contracts/schemas/${name}.schema.json`), 'utf8')));
}
for (const [name, value] of [['hearthroom.lock', lock], ['assets-manifest', assetManifest], ['card', card]]) {
  const validate = ajv.getSchema(`https://hearthroom.github.io/components/contracts/schemas/${name}.schema.json`);
  if (!validate(value)) throw new Error(`${name}: ${JSON.stringify(validate.errors)}`);
}
console.log(JSON.stringify({ out, engine: opts.engine, hosting: opts.hosting, commit, assets: Object.keys(assets) }));
