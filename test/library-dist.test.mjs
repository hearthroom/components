// A library component ships one bundled dist/index.mjs. It must export exactly what
// its source entry exports, so the README and the published file never disagree.
import assert from 'node:assert/strict';
import test from 'node:test';

const LIBRARIES = { changelog: 'src/changelog.mjs', collection: 'src/collection.mjs', 'map-render': 'src/index.mjs', 'adv-kit': 'src/index.mjs' };
for (const [name, entry] of Object.entries(LIBRARIES)) {
  test(`${name} dist exports its source entry`, async () => {
    const source = await import(new URL(`../components/${name}/${entry}`, import.meta.url));
    const dist = await import(new URL(`../components/${name}/dist/index.mjs`, import.meta.url));
    assert.deepEqual(Object.keys(dist).sort(), Object.keys(source).sort());
  });
}
