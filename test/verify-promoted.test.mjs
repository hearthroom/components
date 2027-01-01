import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { verifyPromotedComponents } from '../scripts/verify-promoted.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Suki',
      GIT_AUTHOR_EMAIL: 'suki@sukisuki.ai',
      GIT_COMMITTER_NAME: 'Suki',
      GIT_COMMITTER_EMAIL: 'suki@sukisuki.ai',
    },
  }).trim();
}

function manifest({ id, version, distBytes, coverBytes, deps = {} }) {
  return {
    id,
    version,
    kind: 'library',
    engine: 'none',
    rating: 'G',
    title: { en: 'Table', 'zh-Hant': '多席記憶' },
    summary: { en: 'Summary', 'zh-Hant': '摘要' },
    license: 'MIT',
    authors: ['Hearthroom'],
    cover: 'media/cover.webp',
    screenshots: ['media/cover.webp'],
    entry: 'dist/index.mjs',
    requires: { protocol: 2, capabilities: [], components: deps },
    files: [
      { path: 'dist/index.mjs', bytes: distBytes.length, sha256: sha256(distBytes), license: 'MIT' },
      { path: 'conformance/fixture.mjs', bytes: 7, sha256: sha256(Buffer.from('fixture')), license: 'MIT' },
    ],
    provides: { commands: [], events: [], contexts: [], tools: [], variables: null },
    saveVersion: 1,
    agentGuide: 'AGENTS.md',
  };
}

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'verify-promoted-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const officialDir = join(root, 'official');
  const communityDir = join(root, 'community');
  const dist = Buffer.from('export const table = "2.0.0";\n');
  const cover = Buffer.from('cover-webp');
  const variants = [
    [communityDir, 'community/multi-context-table', { 'community/game-core': '^1.0.8' }],
    [officialDir, 'official/multi-context-table', { 'official/game-core': '^1.0.8' }],
  ];
  for (const [dir, id, deps] of variants) {
    mkdirSync(join(dir, 'components/multi-context-table/dist'), { recursive: true });
    mkdirSync(join(dir, 'components/multi-context-table/conformance'), { recursive: true });
    mkdirSync(join(dir, 'components/multi-context-table/media'), { recursive: true });
    writeFileSync(join(dir, 'components/multi-context-table/dist/index.mjs'), dist);
    writeFileSync(join(dir, 'components/multi-context-table/dist/LICENSE.txt'), 'licence-bytes');
    writeFileSync(join(dir, 'components/multi-context-table/conformance/fixture.mjs'), 'fixture');
    writeFileSync(join(dir, 'components/multi-context-table/media/cover.webp'), cover);
    writeFileSync(join(dir, 'components/multi-context-table/media/extra.webp'), 'extra-media');
    writeFileSync(join(dir, 'components/multi-context-table/component.json'), JSON.stringify(manifest({ id, version: '2.0.0', distBytes: dist, coverBytes: cover, deps }), null, 2) + '\n');
  }
  writeFileSync(
    join(officialDir, 'components/multi-context-table/README.md'),
    '# Table\n\nOfficial wording lives here; docs are not byte-compared with the tag.\n',
  );
  writeFileSync(join(officialDir, 'components/multi-context-table/AGENTS.md'), 'Agent guide.\n');
  git(communityDir, 'init', '-b', 'main');
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'release 2.0.0');
  const tagCommit = git(communityDir, 'rev-parse', 'HEAD');
  git(communityDir, 'tag', 'multi-context-table@2.0.0');
  git(communityDir, 'update-ref', 'refs/remotes/origin/main', tagCommit);
  return { officialDir, communityDir, tagCommit, dist, cover };
}

test('verifies published files and media byte for byte against the community release tag', (t) => {
  const { officialDir, communityDir, tagCommit } = createFixture(t);
  const result = verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] });
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'multi-context-table');
  assert.equal(result[0].version, '2.0.0');
  assert.equal(result[0].tag, 'multi-context-table@2.0.0');
  assert.equal(result[0].communityCommit, tagCommit);
  assert.deepEqual(result[0].files.map((f) => f.path), ['conformance/fixture.mjs', 'dist/LICENSE.txt', 'dist/index.mjs']);
  assert.deepEqual(result[0].media.map((f) => f.path), ['media/cover.webp', 'media/extra.webp']);
});

test('rejects a changed official published file even when the manifest carries the new hash', (t) => {
  const { officialDir, communityDir, dist } = createFixture(t);
  const component = join(officialDir, 'components/multi-context-table');
  const changed = Buffer.from('export const table = "tampered";\n');
  writeFileSync(join(component, 'dist/index.mjs'), changed);
  const m = JSON.parse(readFileSync(join(component, 'component.json'), 'utf8'));
  const entry = m.files.find((f) => f.path === 'dist/index.mjs');
  entry.bytes = changed.length;
  entry.sha256 = sha256(changed);
  writeFileSync(join(component, 'component.json'), JSON.stringify(m, null, 2) + '\n');
  assert.notEqual(sha256(changed), sha256(dist));
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /differs from tag|dist\/index\.mjs.*tag/i,
  );
});

test('reads the release tag, not the community working tree or another commit', (t) => {
  const { officialDir, communityDir, dist } = createFixture(t);
  const component = join(officialDir, 'components/multi-context-table');
  const changed = Buffer.from('export const table = "changed-after-tag";\n');
  writeFileSync(join(component, 'dist/index.mjs'), changed);
  const m = JSON.parse(readFileSync(join(component, 'component.json'), 'utf8'));
  const entry = m.files.find((f) => f.path === 'dist/index.mjs');
  entry.bytes = changed.length;
  entry.sha256 = sha256(changed);
  writeFileSync(join(component, 'component.json'), JSON.stringify(m, null, 2) + '\n');
  const community = join(communityDir, 'components/multi-context-table');
  writeFileSync(join(community, 'dist/index.mjs'), changed);
  const cm = JSON.parse(readFileSync(join(community, 'component.json'), 'utf8'));
  const centry = cm.files.find((f) => f.path === 'dist/index.mjs');
  centry.bytes = changed.length;
  centry.sha256 = sha256(changed);
  writeFileSync(join(community, 'component.json'), JSON.stringify(cm, null, 2) + '\n');
  git(communityDir, 'commit', '-am', 'working tree moved on');
  assert.notEqual(sha256(changed), sha256(dist));
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /differs from tag|dist\/index\.mjs.*tag/i,
  );
});

test('rejects a missing release tag and a manifest hash that disagrees with the tag bytes', (t) => {
  const { officialDir, communityDir, dist } = createFixture(t);
  const component = join(officialDir, 'components/multi-context-table');
  const missing = JSON.parse(readFileSync(join(component, 'component.json'), 'utf8'));
  missing.version = '9.0.0';
  writeFileSync(join(component, 'component.json'), JSON.stringify(missing, null, 2) + '\n');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /Tag multi-context-table@9\.0\.0 not found/,
  );
  writeFileSync(join(component, 'component.json'), JSON.stringify(manifest({ id: 'official/multi-context-table', version: '2.0.0', distBytes: dist, coverBytes: Buffer.from('cover-webp') }), null, 2) + '\n');
  const m = JSON.parse(readFileSync(join(component, 'component.json'), 'utf8'));
  m.files.find((f) => f.path === 'dist/index.mjs').sha256 = '0'.repeat(64);
  assert.notEqual(sha256(dist), '0'.repeat(64));
  writeFileSync(join(component, 'component.json'), JSON.stringify(m, null, 2) + '\n');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /differs from tag|sha256/i,
  );
});

test('rejects catalog media that no longer matches the tag', (t) => {
  const { officialDir, communityDir } = createFixture(t);
  writeFileSync(join(officialDir, 'components/multi-context-table/media/cover.webp'), 'other-cover');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /media\/cover\.webp.*tag/i,
  );
});

test('rejects a changed dist file that component.json does not list', (t) => {
  const { officialDir, communityDir } = createFixture(t);
  writeFileSync(join(officialDir, 'components/multi-context-table/dist/LICENSE.txt'), 'tampered');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /dist\/LICENSE\.txt.*community tag/i,
  );
});

test('rejects extra official dist or media files and missing tag media', (t) => {
  const { officialDir, communityDir } = createFixture(t);
  const component = join(officialDir, 'components/multi-context-table');
  writeFileSync(join(component, 'dist/EXTRA.bin'), 'not-in-tag');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /dist\/EXTRA\.bin.*not in community tag/i,
  );
  rmSync(join(component, 'dist/EXTRA.bin'));
  rmSync(join(component, 'media/extra.webp'));
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /media\/extra\.webp.*missing in the official component/i,
  );
});

test('compares the whole component manifest, allowing only the id and core dependency prefix to differ', (t) => {
  const { officialDir, communityDir, dist, cover } = createFixture(t);
  // Fixture community depends on community/game-core and official on official/game-core: allowed.
  verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] });
  const component = join(officialDir, 'components/multi-context-table');
  const m = JSON.parse(readFileSync(join(component, 'component.json'), 'utf8'));
  m.rating = 'R';
  writeFileSync(join(component, 'component.json'), JSON.stringify(m, null, 2) + '\n');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /manifest.*tag|differs/i,
  );
  // Changing a dependency range is also rejected.
  m.rating = 'G';
  m.requires.components['official/game-core'] = '^9.0.0';
  writeFileSync(join(component, 'component.json'), JSON.stringify(m, null, 2) + '\n');
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /manifest.*tag|differs/i,
  );
  assert.ok(dist && cover);
});

test('rejects a release tag that is not an ancestor of community origin/main', (t) => {
  const { officialDir, communityDir } = createFixture(t);
  const tree = git(communityDir, 'rev-parse', 'HEAD^{tree}');
  const orphan = git(communityDir, 'commit-tree', tree, '-m', 'not on main');
  git(communityDir, 'tag', '-f', 'multi-context-table@2.0.0', orphan);
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /not.*origin\/main|ancestor/i,
  );
});

test('rejects symlinks in official dist or media', (t) => {
  const { officialDir, communityDir } = createFixture(t);
  symlinkSync('index.mjs', join(officialDir, 'components/multi-context-table/dist/alias.mjs'));
  assert.throws(
    () => verifyPromotedComponents({ targetRoot: officialDir, communityRepo: communityDir, components: ['multi-context-table'] }),
    /symlink/i,
  );
});
