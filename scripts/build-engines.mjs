// Builds the engine components' dist/ files. The output is committed, and CI rebuilds
// it and fails on any difference, so the published files always match this source.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const at = (...p) => path.join(root, ...p);

const common = { bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'inline', logLevel: 'warning' };

await build({ ...common, entryPoints: [at('components/engine-three/src/entry.mjs')], outfile: at('components/engine-three/dist/index.mjs') });
await build({ ...common, entryPoints: [at('components/engine-phaser/src/adapter.mjs')], outfile: at('components/engine-phaser/dist/index.mjs') });
await build({ ...common, entryPoints: [at('components/template-harbor/src/harbor.mjs')], outfile: at('components/template-harbor/dist/harbor.mjs') });

const phaserPkg = at('node_modules/phaser');
const version = JSON.parse(await readFile(path.join(phaserPkg, 'package.json'), 'utf8')).version;
if (version !== '4.3.0') throw new Error('engine-phaser pins Phaser 4.3.0, found ' + version);
await mkdir(at('components/engine-phaser/dist'), { recursive: true });
await copyFile(path.join(phaserPkg, 'dist/phaser.esm.min.js'), at('components/engine-phaser/dist/phaser.esm.min.js'));
await copyFile(path.join(phaserPkg, 'LICENSE.md'), at('components/engine-phaser/dist/PHASER-LICENSE.md'));
const threePkg = at('node_modules/three');
const threeVersion = JSON.parse(await readFile(path.join(threePkg, 'package.json'), 'utf8')).version;
if (threeVersion !== '0.187.0') throw new Error('engine-three pins Three.js r187, found ' + threeVersion);
await copyFile(path.join(threePkg, 'LICENSE'), at('components/engine-three/dist/THREE-LICENSE'));
