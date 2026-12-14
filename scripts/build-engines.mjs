// Builds the engine, template and barrier components' dist/ files and writes the files list of
// each component.json. The output is committed, and CI rebuilds it and fails on any
// difference, so the published files and their hashes always match this source.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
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
await build({ ...common, entryPoints: [at('components/template-harbor/src/harbor.mjs')], outfile: at('components/template-harbor/dist/harbor.mjs') });
await build({ ...common, entryPoints: [at('components/game-barrier/src/index.mjs')], outfile: at('components/game-barrier/dist/index.mjs') });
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

// The files a card receives, in a fixed order. Every file here is MIT licensed and
// carries its licence text; the separate licence files stay in the repository.
const published = {
  'engine-phaser': ['dist/index.mjs', 'dist/phaser.esm.min.js', 'dist/templates/harbor.mjs'],
  'engine-three': ['dist/index.mjs', 'dist/templates/harbor.mjs'],
  'template-harbor': ['dist/harbor.mjs'],
  'game-barrier': ['dist/index.mjs'],
};
for (const [name, list] of Object.entries(published)) {
  const manifestPath = at('components', name, 'component.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.files = await Promise.all(list.map(async (file) => {
    const bytes = await readFile(at('components', name, file));
    return { path: file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), license: 'MIT' };
  }));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
