// Builds a game template card folder for one engine and one hosting choice from cards/<name>
// and committed official/community components. Component and card files must be committed:
// the lock pins each component's release tag commit (or repo HEAD when untagged) and hashes
// its committed manifest bytes.
// Usage: node scripts/build-demo-card.mjs [--card cards/harbor | --card ../components-community/cards/wolf6]
//          --engine phaser|three|dom
//          --hosting library|github [--repo owner/repo --ref main --root assets]
//          [--community-repo ../components-community] [--barrier official|community] --out <dir>
//
// A card folder holds card.json, launch.mjs (relative imports are bundled), and
// optionally definition.md, welcome.md, README.md, contexts/, art/ (each file becomes an asset
// keyed by its name without the extension; art.json may set aiGenerated or group per
// key) and the files game.promoImages lists. The launch rule reads the scripts as
// assets: core, barrier, and engine/phaser + engine/adapter or engine/three (none for dom).
// A card's build.json may list more official or community components
// ({ "components": ["community/virtual-input", "community/game-hud-kit"] });
// each is locked and its dist/index.mjs becomes a boot key named after it (virtual-input).
// A launch rule holds 512 KB. A card whose program is larger names its main module there
// ({ "app": "app.mjs" }): it is bundled into assets/app/ under the boot key `app`, and the rule,
// which then must not import it, loads it by URL. A push writes over the library file of the
// same name, so the file is named by its hash: the rule of one version can never load the program
// of another, also when two cards share a folder.
// The file has a public URL, and it is not minified: anyone can read the program without opening
// the card. Leave `app` out of a card whose author wants to keep the program back.
// Every published version needs its own file for as long as it can be played: do not delete an
// older one from the library while a published card still loads it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import Ajv from 'ajv';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const at = (...p) => path.join(root, ...p);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const gitAt = (repoRoot, ...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const gitBytesAt = (repoRoot, ...args) => execFileSync('git', ['-C', repoRoot, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
const json = (value) => JSON.stringify(value, null, 2) + '\n';

const { values: opts } = parseArgs({ options: {
  card: { type: 'string', default: 'cards/harbor' }, engine: { type: 'string' }, hosting: { type: 'string' }, out: { type: 'string' },
  repo: { type: 'string' }, ref: { type: 'string', default: 'main' }, root: { type: 'string', default: 'assets' },
  'community-repo': { type: 'string' }, barrier: { type: 'string' }, 'preserve-existing-promo': { type: 'boolean', default: false },
} });
if (!['phaser', 'three', 'dom'].includes(opts.engine)) throw new Error('--engine must be phaser, three or dom');
if (!['library', 'github'].includes(opts.hosting)) throw new Error('--hosting must be library or github');
if (!opts.out) throw new Error('--out is required');
if (opts.hosting === 'github' && !opts.repo) throw new Error('--repo is required for GitHub hosting');
if (opts.barrier && !['official', 'community'].includes(opts.barrier)) throw new Error('--barrier must be official or community');

const defaultCommunity = process.env.HEARTHROOM_COMMUNITY_COMPONENTS_DIR || path.resolve(root, '..', 'components-community');
const communityRoot = opts['community-repo']
  ? path.resolve(opts['community-repo'])
  : (existsSync(path.join(defaultCommunity, 'hearthroom-source.json')) ? defaultCommunity : null);

const REPO_META = {
  official: { source: 'github:hearthroom/components', repoRoot: root },
  community: { source: 'github:hearthroom/components-community', repoRoot: communityRoot },
};

function resolveComponentRef(id) {
  const m = /^(official|community)\/([a-z0-9-]+)$/.exec(id);
  if (!m) throw new Error(`Invalid component reference ${id} (expected official/<name> or community/<name>)`);
  const [, sourceKind, name] = m;
  const meta = REPO_META[sourceKind];
  if (!meta.repoRoot) {
    throw new Error(`Component ${id} requires --community-repo (or HEARTHROOM_COMMUNITY_COMPONENTS_DIR / sibling ../components-community)`);
  }
  const relDir = `components/${name}`;
  if (!existsSync(path.join(meta.repoRoot, relDir, 'component.json'))) {
    throw new Error(`Component ${id} not found in ${sourceKind} repo (${meta.repoRoot})`);
  }
  return { id, sourceKind, name, relDir, source: meta.source, repoRoot: meta.repoRoot };
}

function resolveCommitForComponent(ref, headCommit, headManifestBytes) {
  const manifest = JSON.parse(headManifestBytes.toString('utf8'));
  const tagRef = `refs/tags/${ref.name}@${manifest.version}`;
  try {
    const tagCommit = gitAt(ref.repoRoot, 'rev-list', '-n', '1', tagRef).trim();
    if (/^[a-f0-9]{40}$/.test(tagCommit)) {
      const tagManifestBytes = gitBytesAt(ref.repoRoot, 'show', `${tagCommit}:${ref.relDir}/component.json`);
      if (Buffer.compare(tagManifestBytes, headManifestBytes) === 0) {
        return tagCommit;
      }
    }
  } catch {
    // Release tag not present yet (e.g. local dev or fixture); pin HEAD.
  }
  return headCommit;
}

// The card is in this repository or in the community one. Real paths, so a link on the way
// (macOS links its temporary folder) does not make the same folder look like another.
const real = (p) => (existsSync(p) ? realpathSync(p) : p);
const cardFolder = real(path.resolve(root, opts.card));
const cardIn = (repo) => path.relative(real(repo), cardFolder).split(path.sep).join('/');
const COMMUNITY_CARD = communityRoot !== null && /^cards\/[^/]+$/.test(cardIn(communityRoot));
const cardRoot = COMMUNITY_CARD ? real(communityRoot) : real(root), CARD = cardIn(cardRoot);
const inCard = (...p) => path.join(cardFolder, ...p);
// test/fixtures/cards/ holds the build's own test card.
if (!/^(test\/fixtures\/)?cards\/[^/]+$/.test(CARD) || !existsSync(inCard('card.json'))) throw new Error('--card must name a folder under cards/ with a card.json, here or in the community repository');
// The harbor is the platform's own game template card: its template, tools and contexts come
// from template-harbor, and its name and engine tag follow the engine.
const HARBOR = !COMMUNITY_CARD && CARD === 'cards/harbor';
// Cards pushed from one account share its media library; each card keeps its own folder
// so one card's component files never overwrite another's.
const folder = JSON.parse(await readFile(inCard('card.json'), 'utf8')).media?.folder;
if (!HARBOR && (!folder || folder === 'harbor-demo')) throw new Error('card.json media.folder must name this card\'s own library folder');

if (HARBOR && opts.engine === 'dom') throw new Error('The harbor template needs a 2D or 3D engine');

const barrierKind = opts.barrier
  || (communityRoot && existsSync(path.join(communityRoot, 'components/game-barrier/component.json')) ? 'community' : 'official');
const barrierId = `${barrierKind}/game-barrier`;
const settings = existsSync(inCard('build.json')) ? JSON.parse(await readFile(inCard('build.json'), 'utf8')) : {};
const extras = settings.components ?? [], APP = settings.app ?? null;
if (APP !== null && (!/^[a-z0-9-]+\.mjs$/.test(APP) || !existsSync(inCard(APP)))) throw new Error('build.json app must name a .mjs file of the card folder');

const componentIds = [...new Set([
  'official/game-core',
  ...(opts.engine === 'dom' ? [] : [`official/engine-${opts.engine}`]),
  barrierId,
  ...extras,
])];
const COMPONENT_REFS = componentIds.map(resolveComponentRef);
const byId = Object.fromEntries(COMPONENT_REFS.map((c) => [c.id, c]));

let harborTemplateRoot = null;
if (HARBOR) {
  if (communityRoot && existsSync(path.join(communityRoot, 'components/template-harbor/templates/tools.json'))) {
    harborTemplateRoot = path.join(communityRoot, 'components/template-harbor');
  } else if (existsSync(at('components/template-harbor/templates/tools.json'))) {
    harborTemplateRoot = at('components/template-harbor');
  } else {
    throw new Error('cards/harbor requires template-harbor (pass --community-repo or keep components/template-harbor)');
  }
}

const officialPaths = [
  ...COMPONENT_REFS.filter((c) => c.sourceKind === 'official').map((c) => c.relDir),
  ...(COMMUNITY_CARD ? [] : [CARD]),
  ...(HARBOR && harborTemplateRoot.startsWith(root + path.sep) ? ['components/template-harbor'] : []),
];
const officialDirty = gitAt(root, 'status', '--porcelain', '--', ...officialPaths).trim();
if (officialDirty) throw new Error('Commit the official component and card files first:\n' + officialDirty);

const communityPaths = [
  ...COMPONENT_REFS.filter((c) => c.sourceKind === 'community').map((c) => c.relDir),
  ...(COMMUNITY_CARD ? [CARD] : []),
  ...(HARBOR && communityRoot && harborTemplateRoot.startsWith(communityRoot + path.sep) ? ['components/template-harbor'] : []),
];
if (communityPaths.length > 0) {
  const communityDirty = gitAt(communityRoot, 'status', '--porcelain', '--', ...communityPaths).trim();
  if (communityDirty) throw new Error('Commit the community component and card files first:\n' + communityDirty);
}

const headBySource = {
  official: gitAt(root, 'rev-parse', 'HEAD').trim(),
  ...(communityPaths.length > 0 ? { community: gitAt(communityRoot, 'rev-parse', 'HEAD').trim() } : {}),
};

const out = path.resolve(opts.out);
let preservedPromo = null;
if (opts['preserve-existing-promo'] && existsSync(path.join(out, 'card.json'))) {
  const existingCard = JSON.parse(await readFile(path.join(out, 'card.json'), 'utf8'));
  const existingPromos = existingCard?.game?.promoImages;
  if (Array.isArray(existingPromos) && existingPromos.length > 0) {
    const files = [];
    for (const rel of existingPromos) {
      const full = path.join(out, rel);
      if (existsSync(full)) files.push({ rel, bytes: await readFile(full) });
    }
    if (files.length === existingPromos.length) preservedPromo = { list: existingPromos, files };
  }
}
// Rebuild in place but keep the CLI sync state, so the next push updates the same card.
await mkdir(out, { recursive: true });
for (const entry of await readdir(out)) {
  if (entry !== '.hearthroom') await rm(path.join(out, entry), { recursive: true, force: true });
}
await mkdir(path.join(out, 'assets'), { recursive: true });

const ENGINE_ID = opts.engine === 'dom' ? null : `official/engine-${opts.engine}`;
// Asset keys the launch rule and the template scenes read.
const KEYS = {
  core: ['official/game-core', 'dist/index.mjs'],
  barrier: [barrierId, 'dist/index.mjs'],
  ...(HARBOR ? { template: [ENGINE_ID, 'dist/templates/harbor.mjs'] } : {}),
  ...{
    phaser: { 'engine/phaser': [ENGINE_ID, 'dist/phaser.esm.min.js'], 'engine/adapter': [ENGINE_ID, 'dist/index.mjs'] },
    three: { 'engine/three': [ENGINE_ID, 'dist/index.mjs'] },
    dom: {},
  }[opts.engine],
  ...Object.fromEntries(extras.map((id) => [byId[id].name, [id, 'dist/index.mjs']])),
};
const KIND = { webp: 'image', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', mp3: 'audio', ogg: 'audio', wav: 'audio', m4a: 'audio',
  mp4: 'video', webm: 'video', woff: 'font', woff2: 'font', json: 'json', wasm: 'wasm', js: 'script', mjs: 'script' };
const artFiles = existsSync(inCard('art')) ? (await readdir(inCard('art'))).filter((f) => !f.startsWith('.')).sort() : [];
const ART = HARBOR ? {
  phaser: { boat: 'boat.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
  three: { water: 'water.webp', crate: 'crate.webp', 'sfx-pick': 'pick.mp3' },
}[opts.engine] : Object.fromEntries(artFiles.map((f) => [f.replace(/\.[^.]+$/, ''), f]));
const artMeta = existsSync(inCard('art.json')) ? JSON.parse(await readFile(inCard('art.json'), 'utf8')) : {};
for (const key of Object.keys(ART)) if (KEYS[key] || (APP && key === 'app')) throw new Error(`art/${ART[key]} uses the reserved asset key ${key}`);

const lock = { lock: 1, components: [], hosting: opts.hosting === 'library'
  ? { assets: 'library', github: null }
  : { assets: 'github', github: { repo: opts.repo, ref: opts.ref, root: opts.root } } };
const dirs = {};
// The CLI checks installed components against the exact manifest bytes the lock hashes.
await rm(path.join(out, '.hearthroom/component-manifests'), { recursive: true, force: true });
await mkdir(path.join(out, '.hearthroom/component-manifests'), { recursive: true });
for (const ref of COMPONENT_REFS) {
  const headCommit = headBySource[ref.sourceKind];
  const manifestBytes = gitBytesAt(ref.repoRoot, 'show', `${headCommit}:${ref.relDir}/component.json`);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (manifest.id !== ref.id) {
    throw new Error(`Manifest in ${ref.repoRoot}/${ref.relDir} has id ${manifest.id}, expected ${ref.id}`);
  }
  const pinnedCommit = resolveCommitForComponent(ref, headCommit, manifestBytes);
  await writeFile(path.join(out, '.hearthroom/component-manifests', sha256(manifestBytes) + '.json'), manifestBytes);
  const cardDir = `assets/components/${ref.sourceKind}/${ref.name}@${manifest.version}`;
  dirs[ref.id] = cardDir;
  for (const f of manifest.files) {
    await mkdir(path.dirname(path.join(out, cardDir, f.path)), { recursive: true });
    await cp(path.join(ref.repoRoot, ref.relDir, f.path), path.join(out, cardDir, f.path));
  }
  lock.components.push({
    id: manifest.id, version: manifest.version, source: ref.source, commit: pinnedCommit,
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
for (const [key, [compId, file]] of Object.entries(KEYS)) await add(key, `${dirs[compId]}/${file}`, 'boot', 'script');
// The CLI lists every file under assets/, so component files no launch key names
// (the harbor template on other cards) are listed too, outside the boot group.
const keyed = new Set(Object.values(KEYS).map(([compId, file]) => `${compId}/${file}`));
for (const item of lock.components) {
  for (const f of item.files) {
    if (keyed.has(`${item.id}/${f.path}`)) continue;
    const kind = KIND[f.path.split('.').pop().toLowerCase()];
    if (kind) await add(`${item.id.split('/')[1]}/${f.path}`, `${item.dir}/${f.path}`, 'components', kind);
  }
}
// Paths in the output are written from the card's repository, so the same source always makes the
// same program, wherever the repository is checked out.
const BUNDLE = { absWorkingDir: cardRoot, bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', charset: 'utf8', legalComments: 'inline', logLevel: 'error' };
if (APP) {
  // Not minified: it is what a reviewer reads.
  const text = (await build({ entryPoints: [inCard(APP)], ...BUNDLE })).outputFiles[0].text;
  // Push rewrites asset paths in the rules only.
  if (/["'`(]assets\//.test(text)) throw new Error(`${APP} names a file under assets/ itself; read it from the manifest the rule hands over`);
  await mkdir(path.join(out, 'assets/app'), { recursive: true });
  const file = `assets/app/app-${sha256(Buffer.from(text)).slice(0, 12)}.mjs`;
  await writeFile(path.join(out, file), text);
  await add('app', file, 'boot', 'script');
}
await mkdir(path.join(out, 'assets/art'), { recursive: true });
for (const [key, file] of Object.entries(ART)) {
  await cp(inCard('art', file), path.join(out, 'assets/art', file));
  const kind = KIND[file.split('.').pop().toLowerCase()];
  if (!kind) throw new Error(`art/${file}: unsupported file type`);
  // Three preloads each art asset on its own, so a sound that cannot load before
  // the first tap (iOS) does not fail the textures with it.
  const group = artMeta[key]?.group || (opts.engine === 'three' ? key : 'art');
  await add(key, `assets/art/${file}`, group, kind, artMeta[key]?.aiGenerated === true);
}
// The cover is the card's own file, named in card.json media.portrait. Push uploads it from
// under assets/; it is listed like every asset there, in a group the game never preloads.
const portrait = JSON.parse(await readFile(inCard('card.json'), 'utf8')).media?.portrait;
const COVER = portrait && !/^https?:/.test(portrait) ? `assets/${path.basename(portrait)}` : null;
if (COVER) {
  if (assets.cover) throw new Error('art/cover uses the asset key the card cover needs');
  await cp(inCard(portrait), path.join(out, COVER));
  await add('cover', COVER, 'cover', 'image');
}
// Push turns only paths under assets/ into addresses, so a picture the introduction shows from
// promo/ is copied there. The card keeps no address of its own, which would name one card's id.
let intro = existsSync(inCard('intro.md')) ? await readFile(inCard('intro.md'), 'utf8') : null;
for (const file of new Set([...(intro ?? '').matchAll(/!\[[^\]]*\]\((promo\/[^\s()]+)\)/g)].map((m) => m[1]))) {
  await mkdir(path.dirname(path.join(out, 'assets', file)), { recursive: true });
  await cp(inCard(file), path.join(out, 'assets', file));
  await add(file, `assets/${file}`, 'cover', 'image');
  intro = intro.replaceAll(`](${file})`, `](assets/${file})`);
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
const source = (await readFile(inCard('launch.mjs'), 'utf8'))
  .replace(/\/\*hr:manifest\*\/[\s\S]*?\/\*\/hr:manifest\*\//, () => JSON.stringify(PLACEHOLDER.manifest))
  .replace(/\/\*hr:engine\*\/[\s\S]*?\/\*\/hr:engine\*\//, () => JSON.stringify(PLACEHOLDER.engine));
const bundled = await build({ stdin: { contents: source, resolveDir: cardFolder, sourcefile: 'launch.mjs', loader: 'js' },
  ...BUNDLE });
let launch = bundled.outputFiles[0].text;
for (const [name, value] of [['manifest', bootManifest], ['engine', opts.engine]]) {
  const token = JSON.stringify(PLACEHOLDER[name]);
  if (launch.split(token).length !== 2) throw new Error(`launch.mjs must contain the hr:${name} marker exactly once`);
  launch = launch.replace(token, () => `/*hr:${name}*/${JSON.stringify(value)}/*/hr:${name}*/`);
}
if (APP) launch = `// This rule only starts the game. The whole program, not minified, is the file
// assets/${assets.app.path}
// ${assets.app.bytes} bytes, sha256 ${assets.app.sha256}
${launch}`;
if (launch.includes('</script')) throw new Error('launch.mjs must not contain a closing script tag');

const card = JSON.parse(await readFile(inCard('card.json'), 'utf8'));
if (COVER) card.media.portrait = COVER;
card.game.engine = opts.engine;
card.hosting = lock.hosting.assets === 'library' ? { assets: 'library' } : { assets: 'github', github: lock.hosting.github };
if (HARBOR) {
  card.tools = JSON.parse(await readFile(path.join(harborTemplateRoot, 'templates/tools.json'), 'utf8'));
  if (opts.engine === 'three') {
    card.name = card.name.replace('（遊戲範本）', '（3D 遊戲範本）');
    card.game.tags.push(4191); // 3D, after the shared gameplay tags.
  } else {
    card.game.tags.push(3871); // 2D, after the shared gameplay tags.
  }
}

const contextDir = HARBOR ? path.join(harborTemplateRoot, 'templates/contexts') : inCard('contexts');
const contextFiles = HARBOR ? ['harbormaster.json', 'harbormaster.preset.json']
  : existsSync(contextDir) ? (await readdir(contextDir)).filter((f) => f.endsWith('.json')).sort() : [];
if (contextFiles.length) await mkdir(path.join(out, 'contexts'), { recursive: true });
for (const file of contextFiles) await cp(path.join(contextDir, file), path.join(out, 'contexts', file));
// cards/harbor/README.md documents the repository card, not the card itself.
if (intro !== null) await writeFile(path.join(out, 'intro.md'), intro);
for (const file of ['definition.md', 'welcome.md', ...(HARBOR ? [] : ['README.md'])]) if (existsSync(inCard(file))) await cp(inCard(file), path.join(out, file));
for (const file of card.game.promoImages || []) {
  await mkdir(path.dirname(path.join(out, file)), { recursive: true });
  await cp(inCard(file), path.join(out, file));
}
if ((!card.game.promoImages || card.game.promoImages.length === 0) && preservedPromo) {
  card.game.promoImages = preservedPromo.list;
  for (const { rel, bytes } of preservedPromo.files) {
    await mkdir(path.dirname(path.join(out, rel)), { recursive: true });
    await writeFile(path.join(out, rel), bytes);
  }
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
console.log(JSON.stringify({
  out,
  card: CARD,
  engine: opts.engine,
  hosting: opts.hosting,
  commit: headBySource.official,
  ...(headBySource.community ? { communityCommit: headBySource.community } : {}),
  assets: Object.keys(assets),
}));
