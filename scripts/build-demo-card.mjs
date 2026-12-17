// Builds a game template card folder for one engine and one hosting choice from cards/<name>
// and the components at this repository's HEAD commit. The component and card files
// must be committed: the lock pins HEAD and the manifest hash comes from it.
// Usage: node scripts/build-demo-card.mjs [--card cards/harbor] --engine phaser|three|dom
//          --hosting library|github [--repo owner/repo --ref main --root assets] --out <dir>
//
// A card folder holds card.json, launch.mjs (relative imports are bundled), and
// optionally definition.md, welcome.md, README.md, contexts/, art/ (each file becomes an asset
// keyed by its name without the extension; art.json may set aiGenerated or group per
// key) and the files game.promoImages lists. The launch rule reads the scripts as
// assets: core, barrier, and engine/phaser + engine/adapter or engine/three (none for dom).
// A card's build.json may list more official components ({ "components": ["official/virtual-input"] });
// each is locked and its dist/index.mjs becomes a boot key named after it (virtual-input).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import Ajv from 'ajv';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const at = (...p) => path.join(root, ...p);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
const gitBytes = (...args) => execFileSync('git', ['-C', root, ...args]);
const json = (value) => JSON.stringify(value, null, 2) + '\n';

const { values: opts } = parseArgs({ options: {
  card: { type: 'string', default: 'cards/harbor' }, engine: { type: 'string' }, hosting: { type: 'string' }, out: { type: 'string' },
  repo: { type: 'string' }, ref: { type: 'string', default: 'main' }, root: { type: 'string', default: 'assets' },
} });
if (!['phaser', 'three', 'dom'].includes(opts.engine)) throw new Error('--engine must be phaser, three or dom');
if (!['library', 'github'].includes(opts.hosting)) throw new Error('--hosting must be library or github');
if (!opts.out) throw new Error('--out is required');
if (opts.hosting === 'github' && !opts.repo) throw new Error('--repo is required for GitHub hosting');

const CARD = path.relative(root, path.resolve(root, opts.card)).split(path.sep).join('/');
// test/fixtures/cards/ holds the build's own test card.
if (!/^(test\/fixtures\/)?cards\/[^/]+$/.test(CARD) || !existsSync(at(CARD, 'card.json'))) throw new Error('--card must name a folder under cards/ with a card.json');
// The harbor is the platform's own game template card: its template, tools and contexts come
// from template-harbor, and its name and engine tag follow the engine.
const HARBOR = CARD === 'cards/harbor';
// Cards pushed from one account share its media library; each card keeps its own folder
// so one card's component files never overwrite another's.
const folder = JSON.parse(await readFile(at(CARD, 'card.json'), 'utf8')).media?.folder;
if (!HARBOR && (!folder || folder === 'harbor-demo')) throw new Error('card.json media.folder must name this card\'s own library folder');

if (HARBOR && opts.engine === 'dom') throw new Error('The harbor template needs a 2D or 3D engine');
const extras = existsSync(at(CARD, 'build.json')) ? JSON.parse(await readFile(at(CARD, 'build.json'), 'utf8')).components ?? [] : [];
const EXTRA_DIRS = extras.map((id) => {
  const name = /^official\/([a-z0-9-]+)$/.exec(id)?.[1];
  if (!name || !existsSync(at('components', name, 'component.json'))) throw new Error(`build.json names ${id}, which is not an official component here`);
  return `components/${name}`;
});

const SOURCE = 'github:hearthroom/components';
const ENGINE_DIR = opts.engine === 'dom' ? null : `components/engine-${opts.engine}`;
const COMPONENTS = [...new Set(['components/game-core', ...(ENGINE_DIR ? [ENGINE_DIR] : []), 'components/game-barrier', ...EXTRA_DIRS])];
const dirty = git('status', '--porcelain', '--', ...COMPONENTS, CARD, ...(HARBOR ? ['components/template-harbor'] : [])).trim();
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
  core: ['components/game-core', 'dist/index.mjs'], barrier: ['components/game-barrier', 'dist/index.mjs'],
  ...(HARBOR ? { template: [ENGINE_DIR, 'dist/templates/harbor.mjs'] } : {}),
  ...{
    phaser: { 'engine/phaser': [ENGINE_DIR, 'dist/phaser.esm.min.js'], 'engine/adapter': [ENGINE_DIR, 'dist/index.mjs'] },
    three: { 'engine/three': [ENGINE_DIR, 'dist/index.mjs'] },
    dom: {},
  }[opts.engine],
  ...Object.fromEntries(EXTRA_DIRS.map((dir) => [dir.slice('components/'.length), [dir, 'dist/index.mjs']])),
};
const KIND = { webp: 'image', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', mp3: 'audio', ogg: 'audio', wav: 'audio', m4a: 'audio',
  mp4: 'video', webm: 'video', woff: 'font', woff2: 'font', json: 'json', wasm: 'wasm', js: 'script', mjs: 'script' };
const artFiles = existsSync(at(CARD, 'art')) ? (await readdir(at(CARD, 'art'))).filter((f) => !f.startsWith('.')).sort() : [];
const ART = HARBOR ? {
  phaser: { boat: 'boat.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
  three: { water: 'water.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
}[opts.engine] : Object.fromEntries(artFiles.map((f) => [f.replace(/\.[^.]+$/, ''), f]));
const artMeta = existsSync(at(CARD, 'art.json')) ? JSON.parse(await readFile(at(CARD, 'art.json'), 'utf8')) : {};
for (const key of Object.keys(ART)) if (KEYS[key]) throw new Error(`art/${ART[key]} uses the reserved asset key ${key}`);

const lock = { lock: 1, components: [], hosting: opts.hosting === 'library'
  ? { assets: 'library', github: null }
  : { assets: 'github', github: { repo: opts.repo, ref: opts.ref, root: opts.root } } };
const dirs = {};
// The CLI checks installed components against the exact manifest bytes the lock hashes.
await rm(path.join(out, '.hearthroom/component-manifests'), { recursive: true, force: true });
await mkdir(path.join(out, '.hearthroom/component-manifests'), { recursive: true });
for (const dir of COMPONENTS) {
  const manifestBytes = gitBytes('show', `${commit}:${dir}/component.json`);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  await writeFile(path.join(out, '.hearthroom/component-manifests', sha256(manifestBytes) + '.json'), manifestBytes);
  const name = manifest.id.split('/')[1];
  const cardDir = `assets/components/official/${name}@${manifest.version}`;
  dirs[dir] = cardDir;
  for (const f of manifest.files) {
    await mkdir(path.dirname(path.join(out, cardDir, f.path)), { recursive: true });
    await cp(at(dir, f.path), path.join(out, cardDir, f.path));
  }
  lock.components.push({
    id: manifest.id, version: manifest.version, source: SOURCE, commit,
    manifestSha256: sha256(manifestBytes), dir: cardDir,
    files: manifest.files.map((f) => ({ path: f.path, sha256: f.sha256 })),
  });
}

lock.components.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const assets = {};
const add = async (key, relative, group, kind, aiGenerated = false) => {
  const bytes = await readFile(path.join(out, relative));
  assets[key] = { path: relative.replace(/^assets\//, ''), bytes: bytes.length, sha256: sha256(bytes), group, kind, aiGenerated };
};
for (const [key, [dir, file]] of Object.entries(KEYS)) await add(key, `${dirs[dir]}/${file}`, 'boot', 'script');
// The CLI lists every file under assets/, so component files no launch key names
// (the harbor template on other cards) are listed too, outside the boot group.
const keyed = new Set(Object.values(KEYS).map(([dir, file]) => `${dir}/${file}`));
for (const item of lock.components) {
  const dir = Object.keys(dirs).find((d) => dirs[d] === item.dir);
  for (const f of item.files) {
    if (keyed.has(`${dir}/${f.path}`)) continue;
    const kind = KIND[f.path.split('.').pop().toLowerCase()];
    if (kind) await add(`${item.id.split('/')[1]}/${f.path}`, `${item.dir}/${f.path}`, 'components', kind);
  }
}
await mkdir(path.join(out, 'assets/art'), { recursive: true });
for (const [key, file] of Object.entries(ART)) {
  await cp(at(CARD, 'art', file), path.join(out, 'assets/art', file));
  const kind = KIND[file.split('.').pop().toLowerCase()];
  if (!kind) throw new Error(`art/${file}: unsupported file type`);
  // Three preloads each art asset on its own, so a sound that cannot load before
  // the first tap (iOS) does not fail the textures with it.
  const group = artMeta[key]?.group || (opts.engine === 'three' ? key : 'art');
  await add(key, `assets/art/${file}`, group, kind, artMeta[key]?.aiGenerated === true);
}
// The cover is the card's own file, named in card.json media.portrait. Push uploads it from
// under assets/; it is listed like every asset there, in a group the game never preloads.
const portrait = JSON.parse(await readFile(at(CARD, 'card.json'), 'utf8')).media?.portrait;
const COVER = portrait && !/^https?:/.test(portrait) ? `assets/${path.basename(portrait)}` : null;
if (COVER) {
  if (assets.cover) throw new Error('art/cover uses the asset key the card cover needs');
  await cp(at(CARD, portrait), path.join(out, COVER));
  await add('cover', COVER, 'cover', 'image');
}
const assetManifest = { version: 1, assets };

// Library hosting: push uploads every relative asset path in the rules and rewrites
// it to the library URL. GitHub hosting: push writes signed /gh/ URLs instead.
const bootManifest = opts.hosting === 'library'
  ? { version: 1, assets: Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, { ...v, url: 'assets/' + v.path }])) }
  : assetManifest;
// The markers become string placeholders before bundling, because the bundler drops
// comments and would reformat the JSON. The manifest goes back in verbatim afterwards,
// so the CLI sees each asset URL exactly as it is in assets/manifest.json.
const PLACEHOLDER = { manifest: '__hr_manifest_placeholder__', engine: '__hr_engine_placeholder__' };
const source = (await readFile(at(CARD, 'launch.mjs'), 'utf8'))
  .replace(/\/\*hr:manifest\*\/[\s\S]*?\/\*\/hr:manifest\*\//, () => JSON.stringify(PLACEHOLDER.manifest))
  .replace(/\/\*hr:engine\*\/[\s\S]*?\/\*\/hr:engine\*\//, () => JSON.stringify(PLACEHOLDER.engine));
const bundled = await build({ stdin: { contents: source, resolveDir: at(CARD), sourcefile: 'launch.mjs', loader: 'js' },
  bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'inline', logLevel: 'error' });
let launch = bundled.outputFiles[0].text;
for (const [name, value] of [['manifest', bootManifest], ['engine', opts.engine]]) {
  const token = JSON.stringify(PLACEHOLDER[name]);
  if (launch.split(token).length !== 2) throw new Error(`launch.mjs must contain the hr:${name} marker exactly once`);
  launch = launch.replace(token, () => `/*hr:${name}*/${JSON.stringify(value)}/*/hr:${name}*/`);
}
if (launch.includes('</script')) throw new Error('launch.mjs must not contain a closing script tag');

const card = JSON.parse(await readFile(at(CARD, 'card.json'), 'utf8'));
if (COVER) card.media.portrait = COVER;
card.game.engine = opts.engine;
card.hosting = lock.hosting.assets === 'library' ? { assets: 'library' } : { assets: 'github', github: lock.hosting.github };
if (HARBOR) {
  card.tools = JSON.parse(await readFile(at('components/template-harbor/templates/tools.json'), 'utf8'));
  if (opts.engine === 'three') {
    card.name = card.name.replace('（遊戲範本）', '（3D 遊戲範本）');
    card.game.tags.push(4191); // 3D, after the shared gameplay tags.
  } else {
    card.game.tags.push(3871); // 2D, after the shared gameplay tags.
  }
}

const contextDir = HARBOR ? 'components/template-harbor/templates/contexts' : `${CARD}/contexts`;
const contextFiles = HARBOR ? ['harbormaster.json', 'harbormaster.preset.json']
  : existsSync(at(contextDir)) ? (await readdir(at(contextDir))).filter((f) => f.endsWith('.json')).sort() : [];
if (contextFiles.length) await mkdir(path.join(out, 'contexts'), { recursive: true });
for (const file of contextFiles) await cp(at(contextDir, file), path.join(out, 'contexts', file));
// cards/harbor/README.md documents the repository card, not the card itself.
for (const file of ['definition.md', 'welcome.md', 'intro.md', ...(HARBOR ? [] : ['README.md'])]) if (existsSync(at(CARD, file))) await cp(at(CARD, file), path.join(out, file));
for (const file of card.game.promoImages || []) {
  await mkdir(path.dirname(path.join(out, file)), { recursive: true });
  await cp(at(CARD, file), path.join(out, file));
}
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
console.log(JSON.stringify({ out, card: CARD, engine: opts.engine, hosting: opts.hosting, commit, assets: Object.keys(assets) }));
