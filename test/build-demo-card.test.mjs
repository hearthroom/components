// build-demo-card --card on a card that is not the harbor: bundling, art keys,
// contexts, promo images, the manifest cache the CLI reads, and the lock order.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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

    // A launch rule may hold 512 KB. Written as \u escapes, a Chinese character takes twice its bytes.
    assert.match(JSON.stringify(read(join(out, 'rules.json'))), /狼人殺 인랑/, 'text is kept as UTF-8');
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
    assert.ok(ids.includes('community/game-barrier'));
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

test('a DOM card with extra community components gets them in the lock and as boot keys, and no engine', (t) => {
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
  assert.deepEqual(ids, ['community/ai-player-roster', 'community/game-barrier', 'community/virtual-input', 'official/game-core']);
  assert.ok(read(join(dir, 'rules.json')).rules[0].replace.includes('/*hr:engine*/"dom"/*/hr:engine*/'));
  assert.ok(!existsSync(join(dir, 'build.json')), 'build settings stay out of the card');
  // Push turns only assets/ paths into addresses, so a promo picture in the introduction moves there.
  assert.equal(readFileSync(join(dir, 'intro.md'), 'utf8'),
    readFileSync(join(root, 'test/fixtures/cards/extras/intro.md'), 'utf8').replace('](promo/one.webp)', '](assets/promo/one.webp)'), 'card page intro copied');
  assert.deepEqual(readFileSync(join(dir, 'assets/promo/one.webp')), readFileSync(join(root, 'test/fixtures/cards/extras/promo/one.webp')));
  assert.equal(manifest.assets['promo/one.webp'].group, 'cover', 'listed, and never preloaded');
});

test('a card that names its app gets it as a file of its own, and a rule that says where it is', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'card-build-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', 'test/fixtures/cards/app-file', '--engine', 'dom',
    '--hosting', 'library', '--out', dir], { cwd: root });
  const listed = read(join(dir, 'assets/manifest.json')).assets.app, app = readFileSync(join(dir, 'assets', listed.path));
  // A push writes over the library file of the same name, which a published version may still load.
  assert.equal(listed.path, `app/app-${sha256(app).slice(0, 12)}.mjs`, 'another program is another file');
  assert.deepEqual(readdirSync(join(dir, 'assets/app')), [listed.path.slice(4)]);
  assert.ok(app.includes('only-in-the-app-file 狼人殺') && !/from\s*["']\.\/lib/.test(app), 'bundled, text kept as UTF-8');
  assert.deepEqual([listed.bytes, listed.sha256, listed.group, listed.kind], [app.length, sha256(app), 'boot', 'script']);
  const rule = read(join(dir, 'rules.json')).rules[0].replace;
  assert.ok(!rule.includes('only-in-the-app-file'), 'the rule holds the start only');
  // A reviewer reads the rule: its first lines name the program's file, its size and its hash.
  const top = rule.split('\n').slice(0, 4).join('\n');
  assert.ok(top.includes('assets/' + listed.path) && top.includes(sha256(app)) && top.includes(String(app.length)));
});

test('build.json may only name official or community components that exist', (t) => {
  const dir = mkdtempSync(join(root, 'test/fixtures/cards/tmp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(root, 'test/fixtures/cards/minimal'), dir, { recursive: true });
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ components: ['official/nope'] }));
  assert.throws(() => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', dir.slice(root.length), '--engine', 'dom',
    '--hosting', 'library', '--out', join(dir, 'out')], { cwd: root, stdio: 'pipe' }), /official\/nope/);
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ components: ['community/nope'] }));
  assert.throws(() => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', dir.slice(root.length), '--engine', 'dom',
    '--hosting', 'library', '--out', join(dir, 'out')], { cwd: root, stdio: 'pipe' }), /community\/nope/);
});

test('mixes official core and community components via --community-repo and pins release tag commits', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'card-build-community-'));
  t.after(() => {
    rmSync(work, { recursive: true, force: true });
  });

  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: 'Suki', GIT_AUTHOR_EMAIL: 'suki@sukisuki.ai', GIT_COMMITTER_NAME: 'Suki', GIT_COMMITTER_EMAIL: 'suki@sukisuki.ai' },
  }).trim();

  const commRepo = join(work, 'components-community');
  mkdirSync(join(commRepo, 'components/game-barrier/dist'), { recursive: true });
  mkdirSync(join(commRepo, 'components/virtual-input/dist'), { recursive: true });
  mkdirSync(join(commRepo, 'components/game-hud-kit/dist'), { recursive: true });
  const barrierBytes = Buffer.from('export const createBarrier = () => ({});\n');
  const inputBytes = Buffer.from('export const createVirtualInput = () => ({});\n');
  const hudBytes = Buffer.from('export const createGameHud = () => ({});\n');
  writeFileSync(join(commRepo, 'components/game-barrier/dist/index.mjs'), barrierBytes);
  writeFileSync(join(commRepo, 'components/game-barrier/component.json'), JSON.stringify({
    id: 'community/game-barrier', version: '1.1.4', kind: 'ui', engine: 'none', rating: 'G',
    title: { en: 'Barrier', 'zh-Hant': '擋板' }, summary: { en: 'Barrier', 'zh-Hant': '擋板' },
    license: 'MIT', authors: ['Hearthroom'], cover: 'media/cover.webp', entry: 'dist/index.mjs',
    requires: { protocol: 2, capabilities: [], components: { 'official/game-core': '^1.0.0' } },
    files: [{ path: 'dist/index.mjs', bytes: barrierBytes.length, sha256: sha256(barrierBytes), license: 'MIT' }],
    provides: { commands: [], events: [], contexts: [], tools: [], variables: null }, saveVersion: 1, agentGuide: 'AGENTS.md',
  }, null, 2) + '\n');
  writeFileSync(join(commRepo, 'components/virtual-input/dist/index.mjs'), inputBytes);
  writeFileSync(join(commRepo, 'components/virtual-input/component.json'), JSON.stringify({
    id: 'community/virtual-input', version: '1.0.1', kind: 'ui', engine: 'none', rating: 'G',
    title: { en: 'Input', 'zh-Hant': '輸入' }, summary: { en: 'Input', 'zh-Hant': '輸入' },
    license: 'MIT', authors: ['Hearthroom'], cover: 'media/cover.webp', entry: 'dist/index.mjs',
    requires: { protocol: 2, capabilities: [], components: {} },
    files: [{ path: 'dist/index.mjs', bytes: inputBytes.length, sha256: sha256(inputBytes), license: 'MIT' }],
    provides: { commands: [], events: [], contexts: [], tools: [], variables: null }, saveVersion: 1, agentGuide: 'AGENTS.md',
  }, null, 2) + '\n');
  writeFileSync(join(commRepo, 'components/game-hud-kit/dist/index.mjs'), hudBytes);
  writeFileSync(join(commRepo, 'components/game-hud-kit/component.json'), JSON.stringify({
    id: 'community/game-hud-kit', version: '1.0.2', kind: 'ui', engine: 'none', rating: 'G',
    title: { en: 'HUD', 'zh-Hant': '頂欄' }, summary: { en: 'HUD', 'zh-Hant': '頂欄' },
    license: 'MIT', authors: ['Hearthroom'], cover: 'media/cover.webp', entry: 'dist/index.mjs',
    requires: { protocol: 2, capabilities: [], components: { 'community/game-barrier': '^1.1.2' } },
    files: [{ path: 'dist/index.mjs', bytes: hudBytes.length, sha256: sha256(hudBytes), license: 'MIT' }],
    provides: { commands: [], events: [], contexts: [], tools: [], variables: null }, saveVersion: 1, agentGuide: 'AGENTS.md',
  }, null, 2) + '\n');
  writeFileSync(join(commRepo, 'hearthroom-source.json'), JSON.stringify({
    protocol: 1, name: 'community', components: ['components/game-barrier', 'components/virtual-input', 'components/game-hud-kit'],
  }) + '\n');

  git(commRepo, 'init', '-b', 'main');
  git(commRepo, 'add', '.');
  git(commRepo, 'commit', '-m', 'release community components');
  const tagCommit = git(commRepo, 'rev-parse', 'HEAD');
  git(commRepo, 'tag', 'game-barrier@1.1.4');
  git(commRepo, 'tag', 'virtual-input@1.0.1');
  git(commRepo, 'tag', 'game-hud-kit@1.0.2');
  // Add an unrelated commit after tags to prove lock pins the release tag commit, not HEAD.
  writeFileSync(join(commRepo, 'README.md'), '# community\n');
  git(commRepo, 'add', 'README.md');
  git(commRepo, 'commit', '-m', 'docs update after tags');
  const headCommit = git(commRepo, 'rev-parse', 'HEAD');
  assert.notEqual(headCommit, tagCommit);

  const out = join(work, 'out-minimal');
  execFileSync(process.execPath, [
    'scripts/build-demo-card.mjs', '--card', 'test/fixtures/cards/minimal', '--engine', 'phaser',
    '--hosting', 'library', '--community-repo', commRepo, '--out', out,
  ], { cwd: root });

  const lock = read(join(out, 'hearthroom.lock.json'));
  const barrier = lock.components.find((c) => c.id === 'community/game-barrier');
  assert.ok(barrier, 'community/game-barrier locked');
  assert.equal(barrier.source, 'github:hearthroom/components-community');
  assert.equal(barrier.dir, 'assets/components/community/game-barrier@1.1.4');
  assert.equal(barrier.commit, tagCommit, 'pins exact release tag commit rather than later HEAD');
  const core = lock.components.find((c) => c.id === 'official/game-core');
  assert.ok(core, 'official/game-core locked');
  assert.equal(core.source, 'github:hearthroom/components');

  // Mixed official + community via build.json on cards/starport
  const outStarport = join(work, 'out-starport');
  execFileSync(process.execPath, [
    'scripts/build-demo-card.mjs', '--card', 'cards/starport', '--engine', 'phaser',
    '--hosting', 'library', '--community-repo', commRepo, '--out', outStarport,
  ], { cwd: root });
  const spLock = read(join(outStarport, 'hearthroom.lock.json'));
  assert.deepEqual(
    spLock.components.map((c) => c.id),
    ['community/game-barrier', 'community/game-hud-kit', 'community/virtual-input', 'official/engine-phaser', 'official/game-core'],
  );
  for (const id of ['community/game-barrier', 'community/game-hud-kit', 'community/virtual-input']) {
    const entry = spLock.components.find((c) => c.id === id);
    assert.equal(entry.source, 'github:hearthroom/components-community');
    assert.equal(entry.commit, tagCommit);
  }

  // Dirty community component blocks build
  writeFileSync(join(commRepo, 'components/virtual-input/dist/index.mjs'), '// dirty\n');
  assert.throws(() => execFileSync(process.execPath, [
    'scripts/build-demo-card.mjs', '--card', 'cards/starport', '--engine', 'phaser',
    '--hosting', 'library', '--community-repo', commRepo, '--out', join(work, 'out-dirty'),
  ], { cwd: root, stdio: 'pipe' }), /Commit the community component and card files first/);
});

test('a card kept in the community repository builds from there, with its program in a file of its own', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'card-build-community-card-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const comm = join(work, 'components-community'), card = join(comm, 'cards/table'), out = join(work, 'out');
  const git = (...args) => execFileSync('git', ['-C', comm, '-c', 'user.name=Suki', '-c', 'user.email=suki@sukisuki.ai', ...args], { encoding: 'utf8' }).trim();
  const run = (from, to = out) => execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--card', from, '--engine', 'dom', '--hosting', 'library',
    '--community-repo', comm, '--out', to], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
  cpSync(join(root, 'test/fixtures/cards/app-file'), card, { recursive: true });
  cpSync(card, join(comm, 'elsewhere/table'), { recursive: true });
  cpSync(card, join(comm, 'cards/harbor'), { recursive: true });
  const barrier = Buffer.from('export const createBarrier = () => ({});\n');
  mkdirSync(join(comm, 'components/game-barrier/dist'), { recursive: true });
  writeFileSync(join(comm, 'components/game-barrier/dist/index.mjs'), barrier);
  writeFileSync(join(comm, 'components/game-barrier/component.json'), JSON.stringify({ id: 'community/game-barrier', version: '1.0.0',
    files: [{ path: 'dist/index.mjs', bytes: barrier.length, sha256: sha256(barrier) }] }) + '\n');
  writeFileSync(join(comm, 'hearthroom-source.json'), JSON.stringify({ protocol: 1, name: 'community', components: ['components/game-barrier'] }) + '\n');
  git('init', '-b', 'main'); git('add', '.'); git('commit', '-m', 'a card');

  assert.equal(JSON.parse(run(card)).communityCommit, git('rev-parse', 'HEAD'), 'says which community commit the card came from');
  const listed = read(join(out, 'assets/manifest.json')).assets.app, app = readFileSync(join(out, 'assets', listed.path), 'utf8');
  assert.ok(app.includes('only-in-the-app-file') && app.includes('// cards/table/lib.mjs'), 'named from its own repository, so where that is checked out never changes the program');
  assert.ok(!app.includes(work));
  run(join(comm, 'cards/harbor'), join(work, 'harbor'));
  assert.equal(read(join(work, 'harbor/card.json')).name, 'App file fixture', 'only the harbor of this repository is the template card');

  assert.throws(() => run(join(comm, 'elsewhere/table')), /--card must name a folder under cards\//);
  assert.throws(() => run(join(comm, 'cards/none')), /--card must name a folder under cards\//);
  writeFileSync(join(card, 'lib.mjs'), "export const word = 'changed';\n");
  assert.throws(() => run(card), /Commit the community component and card files first/);
});
