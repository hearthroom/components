// Every component the official source lists must pass its contract and match the files
// it publishes: the catalog and `component add` trust these manifests byte for byte.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv from 'ajv';

const root = new URL('../', import.meta.url);
const ajv = new Ajv({ allErrors: true });
for (const name of ['shared', 'hearthroom-source', 'component', 'hearthroom-index']) {
  ajv.addSchema(JSON.parse(readFileSync(new URL(`contracts/schemas/${name}.schema.json`, root))));
}
const schema = (name) => ajv.getSchema(`https://hearthroom.github.io/components/contracts/schemas/${name}.schema.json`);
const source = JSON.parse(readFileSync(new URL('hearthroom-source.json', root)));

test('the source file passes its contract', () => {
  const validate = schema('hearthroom-source');
  assert.equal(validate(source), true, JSON.stringify(validate.errors));
});

const manifests = new Map(source.components.map((dir) => {
  const at = new URL(dir + '/', root);
  return [dir, { at, manifest: JSON.parse(readFileSync(new URL('component.json', at))) }];
}));
const ids = new Set([...manifests.values()].map(({ manifest }) => manifest.id));

for (const [dir, { at, manifest }] of manifests) {
  test(`${dir} matches its contract and published files`, () => {
    const validate = schema('component');
    assert.equal(validate(manifest), true, JSON.stringify(validate.errors));
    assert.ok(manifest.files.some((f) => f.path === manifest.entry), 'entry is a published file');
    assert.ok(!manifest.entry.startsWith('.author/'), 'entry is a runtime asset');
    for (const f of manifest.files) {
      // The CLI keeps .author files local. Everything else must be hostable.
      const fileType = f.path.startsWith('.author/')
        ? /\.(gd|cfg|godot|tscn|json)$/
        : /\.(mjs|js|wasm|pck|json|png|jpe?g|gif|webp|svg|mp3|wav|ogg|mp4|webm|woff2?)$/;
      assert.match(f.path, fileType, f.path + ' type');
      const bytes = readFileSync(new URL(f.path, at));
      assert.equal(bytes.length, f.bytes, f.path + ' size');
      assert.equal(createHash('sha256').update(bytes).digest('hex'), f.sha256, f.path + ' hash');
    }
    const cover = new URL(manifest.cover, at);
    assert.ok(statSync(cover).size <= 512 * 1024, 'cover within 512 KiB');
    assert.ok(existsSync(new URL(manifest.agentGuide, at)), 'agent guide exists');
    for (const p of [...manifest.provides.contexts, ...manifest.provides.tools]) {
      assert.ok(existsSync(new URL(p, at)), p + ' exists');
    }
    for (const dep of Object.keys(manifest.requires.components)) assert.ok(ids.has(dep), dep + ' is in this source');
  });

  // `hearthroom component pack --check` (the source CI) rebuilds this list and fails on any
  // difference. It keeps every file the manifest already lists, adds the ones it always
  // packs, and sorts by path; so those must all be listed, in path order.
  test(`${dir} lists the files the CLI packs, in path order`, () => {
    const listed = manifest.files.map((f) => f.path);
    for (const p of packedPaths(at, manifest)) assert.ok(listed.includes(p), p + ' is listed');
    assert.deepEqual(listed, [...listed].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), 'sorted by path');
    // A folder the manifest lists from by hand (such as conformance/) must list all of it,
    // so a file added there is not left out of the package.
    for (const folder of new Set(listed.map((p) => p.slice(0, p.lastIndexOf('/'))).filter(Boolean))) {
      for (const e of readdirSync(new URL(folder + '/', at), { withFileTypes: true })) {
        const base = e.name.toLowerCase();
        if (!e.isFile() || base.endsWith('.md') || base.includes('license') || base.startsWith('.')) continue;
        assert.ok(listed.includes(`${folder}/${e.name}`), `${folder}/${e.name} is listed with the rest of its folder`);
      }
    }
  });
}

function packedPaths(at, manifest) {
  const paths = new Set([manifest.entry, manifest.provides.variables, ...manifest.provides.contexts, ...manifest.provides.tools]);
  paths.delete(null); paths.delete(undefined); paths.delete('');
  const walk = (rel) => {
    if (!existsSync(new URL(rel, at))) return;
    for (const e of readdirSync(new URL(rel, at), { withFileTypes: true })) {
      const name = `${rel}/${e.name}`;
      if (e.isDirectory()) { walk(name); continue; }
      const base = e.name.toLowerCase();
      if (base.endsWith('.md') || base.includes('license') || base.startsWith('.')) continue;
      paths.add(name);
    }
  };
  walk('dist'); walk('assets');
  for (const c of manifest.provides.contexts) {
    const companion = c.replace(/\.json$/, '') + '.preset.json';
    if (existsSync(new URL(companion, at))) paths.add(companion);
  }
  return [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// The site lists this source from hearthroom-index.json alone, so every row must say
// exactly what the manifest says, with the source's license filled in where a component
// inherits it. scripts/build-index.mjs writes the file; this keeps it from going stale.
test('the source index matches the manifests it lists', () => {
  const file = new URL('hearthroom-index.json', root);
  assert.ok(existsSync(file), 'hearthroom-index.json exists at the source root');
  assert.ok(statSync(file).size <= 512 * 1024, 'index is at most 512 KiB');
  const index = JSON.parse(readFileSync(file));
  const validate = schema('hearthroom-index');
  assert.equal(validate(index), true, JSON.stringify(validate.errors));
  assert.deepEqual(index.components, [...manifests].map(([dir, { manifest: m }]) => ({
    id: m.id, version: m.version, kind: m.kind, engine: m.engine, title: m.title, summary: m.summary,
    ...(m.keywords?.length ? { keywords: m.keywords } : {}),
    rating: m.rating, license: m.license || source.license, dir,
  })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), 'rows match the manifests, sorted by id as the CLI writes them');
  // The CLI compares the compacted bytes, so language maps keep their keys sorted as it writes them.
  for (const r of index.components) {
    for (const map of [r.title, r.summary]) assert.deepEqual(Object.keys(map), Object.keys(map).sort(), r.id + ' language keys sorted');
  }
  const rows = index.components.map((r) => r.id);
  assert.equal(new Set(rows).size, rows.length, 'IDs are unique');
  for (const id of rows) assert.ok(id.startsWith(source.name + '/'), id + ' uses the source name');
});
