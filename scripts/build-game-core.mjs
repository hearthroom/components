import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../components/game-core/', import.meta.url);
const manifestPath = new URL('component.json', root);
const distribution = new URL('dist/index.mjs', root);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const licenses = [
  ['Ajv', 'ajv', 'LICENSE'],
  ['fast-deep-equal', 'fast-deep-equal', 'LICENSE'],
  ['fast-uri', 'fast-uri', 'LICENSE'],
  ['json-schema-traverse', 'json-schema-traverse', 'LICENSE'],
  ['require-from-string', 'require-from-string', 'license'],
];
const notices = await Promise.all(licenses.map(async ([name, pkg, file]) =>
  name + '\n' + (await readFile(new URL('../node_modules/' + pkg + '/' + file, import.meta.url), 'utf8')).trim()));
// fflate's deflate and inflate are vendored as source (save slots); its MIT notice sits in
// that file's header, which the minified build would drop.
const vendored = await readFile(new URL('src/vendor/fflate.mjs', root), 'utf8');
notices.push('fflate\n' + vendored.slice(vendored.indexOf('/*') + 2, vendored.indexOf('*/')).trim());
const bundledNotice = '/*! Game Core (MIT)\n\n' + notices.join('\n\n') + '\n*/';
const output = await build({
  entryPoints: [fileURLToPath(new URL('src/index.mjs', root))],
  outfile: fileURLToPath(distribution),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2023',
  minify: true,
  legalComments: 'none',
  banner: { js: bundledNotice },
  write: false,
});
const bytes = output.outputFiles[0].contents;
const conformance = ['canvas.mjs', 'fixture.mjs', 'run.mjs', 'runtime.mjs']
  .map(name => 'conformance/' + name);
const artifacts = await Promise.all(
  conformance.map(async path => [path, await readFile(new URL(path, root))]),
);
artifacts.push(['dist/index.mjs', bytes]);
const files = artifacts.map(([path, content]) => ({
  path,
  bytes: content.length,
  sha256: createHash('sha256').update(content).digest('hex'),
  license: 'MIT',
}));
const expectedManifest = JSON.stringify({ ...manifest, files }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (Buffer.compare(await readFile(distribution), bytes) !== 0 ||
      await readFile(manifestPath, 'utf8') !== expectedManifest) throw new Error('Game core artifact or manifest is stale');
} else {
  await writeFile(distribution, bytes);
  await writeFile(manifestPath, expectedManifest);
}
