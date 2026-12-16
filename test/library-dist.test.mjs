// A library component ships one bundled dist/index.mjs. It must export exactly what
// its source entry exports, so the README and the published file never disagree.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

import { LIBRARIES } from '../scripts/libraries.mjs';

for (const [name, { entry, copy = [] }] of Object.entries(LIBRARIES)) {
  test(`${name} dist exports its source entry`, async () => {
    const source = await import(new URL(`../components/${name}/${entry}`, import.meta.url));
    const dist = await import(new URL(`../components/${name}/dist/index.mjs`, import.meta.url));
    assert.deepEqual(Object.keys(dist).sort(), Object.keys(source).sort());
    for (const file of copy) {
      const read = (p) => readFile(new URL(`../components/${name}/${p}`, import.meta.url), 'utf8');
      assert.equal(await read(`dist/${file.split('/').pop()}`), await read(file), `${file} is shipped unchanged`);
    }
  });
}
