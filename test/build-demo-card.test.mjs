// build-demo-card --card on a card that is not the harbor: bundling, art keys,
// contexts, promo images, the manifest cache the CLI reads, and the lock order.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
    // The cover goes under assets/ where the CLI uploads it, listed outside any group the game preloads.
    assert.equal(card.media.portrait, 'assets/cover.png');
    assert.ok(existsSync(join(out, 'assets/cover.png')), 'cover copied');
    assert.deepEqual(readdirSync(join(out, 'contexts')).sort(), ['fixture.json', 'fixture.preset.json']);
    assert.ok(existsSync(join(out, 'welcome.md')) && existsSync(join(out, 'README.md')) && !existsSync(join(out, 'definition.md')));

    const manifest = read(join(out, 'assets/manifest.json'));
    const scripts = engine === 'phaser' ? ['engine/adapter', 'engine/phaser'] : ['engine/three'];
    const boot = Object.entries(manifest.assets).filter(([, a]) => a.group === 'boot').map(([k]) => k);
    assert.deepEqual(boot.sort(), ['barrier', 'core', ...scripts].sort());
    assert.ok(manifest.assets.blip && manifest.assets.hero, 'art keyed by name');
    // Every file under assets/ is listed, as the CLI requires.
    const listed = new Set(Object.values(manifest.assets).map((a) => a.path));
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
    for (const file of walk(join(out, 'assets'))) {
      const rel = file.slice(join(out, 'assets').length + 1);
      if (rel !== 'manifest.json') assert.ok(listed.has(rel), rel + ' listed in the manifest');
    }
    assert.equal(manifest.assets.hero.aiGenerated, true);
    assert.equal(manifest.assets.blip.kind, 'audio');
    assert.equal(manifest.assets.hero.group, engine === 'three' ? 'hero' : 'art');
    assert.ok(!manifest.assets.template, 'no harbor template');
    assert.equal(manifest.assets.cover.group, 'cover');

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

test('a card reusing the harbor media folder is refused', (t) => {
  const dir = mkdtempSync(join(root, 'test/fixtures/cards/tmp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const card = read(join(root, 'test/fixtures/cards/minimal/card.json'));
  writeFileSync(join(dir, 'card.json'), JSON.stringify({ ...card, media: { folder: 'harbor-demo' } }));
  writeFileSync(join(dir, 'launch.mjs'), 'const M = /*hr:manifest*/{}/*/hr:manifest*/; const E = /*hr:engine*/""/*/hr:engine*/;\n');
  assert.throws(() => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', dir.slice(root.length), '--engine', 'phaser',
    '--hosting', 'library', '--out', join(dir, 'out')], { cwd: root, stdio: 'pipe' }), /own library folder/);
});

test('a DOM card with extra official components gets them in the lock and as boot keys, and no engine', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'card-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', 'test/fixtures/cards/extras', '--engine', 'dom',
    '--hosting', 'library', '--out', dir], { cwd: root });
  const card = read(join(dir, 'card.json'));
  assert.equal(card.game.engine, 'dom');
  const manifest = read(join(dir, 'assets/manifest.json'));
  const boot = Object.entries(manifest.assets).filter(([, a]) => a.group === 'boot').map(([k]) => k).sort();
  assert.deepEqual(boot, ['ai-player-roster', 'barrier', 'core', 'virtual-input']);
  const ids = read(join(dir, 'hearthroom.lock.json')).components.map((c) => c.id);
  assert.deepEqual(ids, ['official/ai-player-roster', 'official/game-barrier', 'official/game-core', 'official/virtual-input']);
  assert.ok(read(join(dir, 'rules.json')).rules[0].replace.includes('/*hr:engine*/"dom"/*/hr:engine*/'));
  assert.ok(!existsSync(join(dir, 'build.json')), 'build settings stay out of the card');
  assert.equal(readFileSync(join(dir, 'intro.md'), 'utf8'), readFileSync(join(root, 'test/fixtures/cards/extras/intro.md'), 'utf8'), 'card page intro copied');
});

test('build.json may only name official components that exist', (t) => {
  const dir = mkdtempSync(join(root, 'test/fixtures/cards/tmp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(root, 'test/fixtures/cards/minimal'), dir, { recursive: true });
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ components: ['official/nope'] }));
  assert.throws(() => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', dir.slice(root.length), '--engine', 'dom',
    '--hosting', 'library', '--out', join(dir, 'out')], { cwd: root, stdio: 'pipe' }), /official\/nope/);
});
