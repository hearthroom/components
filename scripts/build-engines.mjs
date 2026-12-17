// Builds the engine, template, barrier and library components' dist/ files and writes the files list of
// each component.json. The output is committed, and CI rebuilds it and fails on any
// difference, so the published files and their hashes always match this source.
import { LIBRARIES } from './libraries.mjs';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const at = (...p) => path.join(root, ...p);

const common = { bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'inline', logLevel: 'warning' };

const threeLicense = (await readFile(at('node_modules/three/LICENSE'), 'utf8')).trim();
// The full licence text travels inside the published file, because a card's media
// library accepts code and data files but not standalone licence texts.
await build({ ...common, entryPoints: [at('components/engine-three/src/entry.mjs')], outfile: at('components/engine-three/dist/index.mjs'),
  banner: { js: '/*! three.js r187 (MIT)\n\n' + threeLicense + '\n*/' } });
await build({ ...common, entryPoints: [at('components/engine-phaser/src/adapter.mjs')], outfile: at('components/engine-phaser/dist/index.mjs') });
await build({ ...common, entryPoints: [at('components/engine-godot/src/entry.mjs')], outfile: at('components/engine-godot/dist/index.mjs') });
await build({ ...common, entryPoints: [at('components/engine-godot/templates/starter/index.mjs')], outfile: at('components/engine-godot/dist/templates/starter.mjs') });
await build({ ...common, entryPoints: [at('components/template-harbor/src/harbor.mjs')], outfile: at('components/template-harbor/dist/harbor.mjs') });
await build({ ...common, entryPoints: [at('components/game-barrier/src/index.mjs')], outfile: at('components/game-barrier/dist/index.mjs') });
// Library components: one self-contained module each, because the media library gives
// every file its own URL and a relative import would not resolve.
for (const [name, { entry, copy = [] }] of Object.entries(LIBRARIES)) {
  await build({ ...common, entryPoints: [at('components', name, entry)], outfile: at('components', name, 'dist/index.mjs') });
  for (const file of copy) await copyFile(at('components', name, file), at('components', name, 'dist', path.basename(file)));
}
for (const engine of ['phaser', 'three']) {
  await build({ ...common, entryPoints: [at(`components/engine-${engine}/templates/harbor/index.mjs`)], outfile: at(`components/engine-${engine}/dist/templates/harbor.mjs`) });
}

const phaserPkg = at('node_modules/phaser');
const version = JSON.parse(await readFile(path.join(phaserPkg, 'package.json'), 'utf8')).version;
if (version !== '4.3.0') throw new Error('engine-phaser pins Phaser 4.3.0, found ' + version);
await mkdir(at('components/engine-phaser/dist'), { recursive: true });
const phaserLicense = (await readFile(path.join(phaserPkg, 'LICENSE.md'), 'utf8')).trim();
const phaserCode = await readFile(path.join(phaserPkg, 'dist/phaser.esm.min.js'), 'utf8');
await writeFile(at('components/engine-phaser/dist/phaser.esm.min.js'), '/*! Phaser 4.3.0 (MIT)\n\n' + phaserLicense + '\n*/\n' + phaserCode);
await copyFile(path.join(phaserPkg, 'LICENSE.md'), at('components/engine-phaser/dist/PHASER-LICENSE.md'));
const threePkg = at('node_modules/three');
const threeVersion = JSON.parse(await readFile(path.join(threePkg, 'package.json'), 'utf8')).version;
if (threeVersion !== '0.187.0') throw new Error('engine-three pins Three.js r187, found ' + threeVersion);
await copyFile(path.join(threePkg, 'LICENSE'), at('components/engine-three/dist/THREE-LICENSE'));

// Each component.json lists the files `hearthroom component pack` would pack, sorted by
// path, because the source CI rebuilds that list and fails on any difference: the entry,
// declared contexts, tools and variables, a context's .preset.json companion, and every
// file under dist/ and assets/ except Markdown, licence and dot files. Each listed file is
// MIT licensed; the code files carry their licence text, the repository keeps the rest.
async function packedPaths(dir, manifest) {
  const paths = new Set([manifest.entry, manifest.provides?.variables, ...(manifest.provides?.contexts || []), ...(manifest.provides?.tools || [])]);
  for (const p of [null, undefined, '']) paths.delete(p);
  async function walk(rel) {
    let entries;
    try { entries = await readdir(path.join(dir, rel), { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of entries) {
      const name = `${rel}/${e.name}`;
      if (e.isDirectory()) { await walk(name); continue; }
      const base = e.name.toLowerCase();
      if (!(base.endsWith('.md') || base.includes('license') || base.startsWith('.'))) paths.add(name);
    }
  }
  await walk('dist');
  await walk('assets');
  for (const c of manifest.provides?.contexts || []) {
    const companion = c.replace(/\.json$/, '') + '.preset.json';
    if (await stat(path.join(dir, companion)).then((s) => s.isFile(), () => false)) paths.add(companion);
  }
  return [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

for (const name of ['engine-phaser', 'engine-three', 'engine-godot', 'template-harbor', 'game-barrier', ...Object.keys(LIBRARIES)]) {
  const dir = at('components', name);
  // A library gets its manifest when it is ready to publish; until then only its dist is built.
  if (!await stat(path.join(dir, 'component.json')).then(() => true, () => false)) continue;
  const manifestPath = path.join(dir, 'component.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.files = await Promise.all((await packedPaths(dir, manifest)).map(async (file) => {
    const bytes = await readFile(path.join(dir, file));
    return { path: file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), license: 'MIT' };
  }));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
