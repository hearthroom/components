#!/usr/bin/env node
// Writes hearthroom-index.json at the source root from hearthroom-source.json and each
// listed component.json. The site reads only this file to list the source, so a row
// carries the manifest's own values, with the source license filled in for a component
// that inherits it. test/catalog.test.mjs checks the committed file against the manifests.
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const source = JSON.parse(await readFile(new URL('hearthroom-source.json', root), 'utf8'));
// The CLI compares this file byte for byte after compacting, and it writes language maps
// with their keys in sorted order.
const byKey = (map) => Object.fromEntries(Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const components = [];
for (const dir of source.components) {
  const m = JSON.parse(await readFile(new URL(`${dir}/component.json`, root), 'utf8'));
  components.push({
    id: m.id, version: m.version, kind: m.kind, engine: m.engine, title: byKey(m.title), summary: byKey(m.summary),
    ...(Array.isArray(m.keywords) && m.keywords.length ? { keywords: m.keywords } : {}),
    rating: m.rating, license: m.license || source.license, dir,
  });
}
// Sorted by id, as `hearthroom component pack` writes it.
components.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const text = JSON.stringify({ protocol: 1, components }, null, 2) + '\n';
if (Buffer.byteLength(text) > 512 * 1024) throw new Error('hearthroom-index.json would exceed 512 KiB');
await writeFile(new URL('hearthroom-index.json', root), text);
