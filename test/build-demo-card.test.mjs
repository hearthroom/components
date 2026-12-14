// build-demo-card --card on a card that is not the harbor: bundling, art keys,
// contexts, promo images, the manifest cache the CLI reads, and the lock order.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('a card under cards/ builds with its own art, contexts, promo images and bundled launch', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'card-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const seed = read(join(root, 'test/fixtures/cards/minimal/card.json'));
  for (const [engine, hosting] of [['phaser', 'library'], ['three', 'github']]) {
    const out = join(dir, engine);
    execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', 'test/fixtures/cards/minimal', '--engine', engine,
      '--hosting', hosting, '--repo', 'example/minimal', '--out', out], { cwd: root });

    const card = read(join(out, 'card.json'));
    assert.deepEqual(card.game.tags, seed.game.tags, 'tags are the author\'s own');
    assert.equal(card.name, seed.name);
    assert.deepEqual(card.tools, seed.tools);
    assert.ok(existsSync(join(out, 'promo/one.webp')), 'promo image copied');
    assert.deepEqual(readdirSync(join(out, 'contexts')).sort(), ['fixture.json', 'fixture.preset.json']);
    assert.ok(existsSync(join(out, 'welcome.md')) && !existsSync(join(out, 'definition.md')));

    const manifest = read(join(out, 'assets/manifest.json'));
    const scripts = engine === 'phaser' ? ['engine/adapter', 'engine/phaser'] : ['engine/three'];
    assert.deepEqual(Object.keys(manifest.assets).sort(), ['barrier', 'blip', 'core', 'hero', ...scripts].sort());
    assert.equal(manifest.assets.hero.aiGenerated, true);
    assert.equal(manifest.assets.blip.kind, 'audio');
    assert.equal(manifest.assets.hero.group, engine === 'three' ? 'hero' : 'art');
    assert.ok(!manifest.assets.template, 'no harbor template');

    const rule = read(join(out, 'rules.json')).rules[0].replace;
    assert.ok(rule.includes('fixture-bundled-') && !/from\s*["']\.\/lib/.test(rule), 'relative import bundled');
    assert.ok(rule.includes('/*hr:manifest*/{"version":1,"assets":{'), 'manifest kept verbatim');
    assert.ok(rule.includes(`/*hr:engine*/"${engine}"/*/hr:engine*/`));

    const lock = read(join(out, 'hearthroom.lock.json'));
    const ids = lock.components.map((c) => c.id);
    assert.deepEqual(ids, [...ids].sort());
    assert.ok(ids.includes('official/game-barrier'));
    for (const c of lock.components) {
      const cached = readFileSync(join(out, '.hearthroom/component-manifests', c.manifestSha256 + '.json'));
      assert.equal(sha256(cached), c.manifestSha256, c.id + ' manifest cache matches the lock');
    }
    assert.equal(readdirSync(join(out, '.hearthroom/component-manifests')).length, lock.components.length);
  }
});

test('a card folder outside cards/ is refused', () => {
  assert.throws(() => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', 'components/game-core', '--engine', 'phaser',
    '--hosting', 'library', '--out', join(tmpdir(), 'never')], { cwd: root, stdio: 'pipe' }), /--card must name a folder/);
});
