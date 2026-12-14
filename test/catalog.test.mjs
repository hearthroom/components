// Every component the official source lists must pass its contract and match the files
// it publishes: the catalog and `component add` trust these manifests byte for byte.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv from 'ajv';

const root = new URL('../', import.meta.url);
const ajv = new Ajv({ allErrors: true });
for (const name of ['shared', 'hearthroom-source', 'component']) {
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
    for (const f of manifest.files) {
      // A card hosts these files in the media library, which accepts only these types.
      assert.match(f.path, /\.(mjs|js|wasm|json|png|jpe?g|gif|webp|svg|mp3|wav|ogg|mp4|webm|woff2?)$/, f.path + ' type');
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
}
