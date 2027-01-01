import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promoteFromCommunity, rewriteOfficialDocs } from '../scripts/promote-from-community.mjs';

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

function makeManifest({ id, version, license = 'MIT', deps = {}, distBytes, fileShaOverride }) {
  const digest = fileShaOverride || sha256(distBytes);
  return {
    id,
    version,
    kind: 'library',
    engine: 'none',
    rating: 'G',
    title: { en: 'Table', 'zh-Hant': '多席記憶' },
    summary: { en: 'Summary', 'zh-Hant': '摘要' },
    license,
    authors: ['Hearthroom'],
    cover: 'media/cover.webp',
    entry: 'dist/index.mjs',
    requires: { protocol: 2, capabilities: [], components: deps },
    files: [{ path: 'dist/index.mjs', bytes: distBytes.length, sha256: digest, license }],
    provides: { commands: [], events: [], contexts: [], tools: [], variables: null },
    saveVersion: 1,
    agentGuide: 'AGENTS.md',
  };
}

function createFixtures(t) {
  const root = mkdtempSync(join(tmpdir(), 'promote-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const officialDir = join(root, 'official');
  const communityDir = join(root, 'community');
  mkdirSync(join(officialDir, 'components/multi-context-table/dist'), { recursive: true });
  mkdirSync(join(officialDir, 'components/game-core/dist'), { recursive: true });
  mkdirSync(join(communityDir, 'components/multi-context-table/dist'), { recursive: true });
  mkdirSync(join(communityDir, 'components/game-barrier/dist'), { recursive: true });

  const oldDist = Buffer.from('export const v = "1.1.0";\n');
  const coreDist = Buffer.from('export const core = "1.0.8";\n');
  writeFileSync(join(officialDir, 'components/multi-context-table/dist/index.mjs'), oldDist);
  writeFileSync(
    join(officialDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'official/multi-context-table', version: '1.1.0', deps: { 'official/game-core': '^1.0.7' }, distBytes: oldDist }), null, 2) + '\n',
  );
  writeFileSync(join(officialDir, 'components/game-core/dist/index.mjs'), coreDist);
  writeFileSync(
    join(officialDir, 'components/game-core/component.json'),
    JSON.stringify(makeManifest({ id: 'official/game-core', version: '1.0.8', distBytes: coreDist }), null, 2) + '\n',
  );
  writeFileSync(
    join(officialDir, 'hearthroom-source.json'),
    JSON.stringify({
      protocol: 1,
      name: 'official',
      owner: 'hearthroom',
      contact: 'https://github.com/hearthroom/components/issues',
      license: 'MIT',
      title: { en: 'Official', 'zh-Hant': '官方' },
      components: ['components/game-core', 'components/multi-context-table'],
    }, null, 2) + '\n',
  );
  writeFileSync(join(officialDir, 'hearthroom-index.json'), JSON.stringify({ protocol: 1, components: [] }, null, 2) + '\n');

  git(communityDir, 'init', '-b', 'main');
  const newDist = Buffer.from('export const v = "1.2.0";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), newDist);
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.2.0', deps: { 'community/game-core': '^1.0.8' }, distBytes: newDist }), null, 2) + '\n',
  );
  writeFileSync(
    join(communityDir, 'components/multi-context-table/README.md'),
    '# multi-context-table\n\nInstall `community/multi-context-table` with `community/game-core`, `community/game-core-helpers`, and optional `community/game-turn-ux`. See [notes](https://github.com/hearthroom/components-community/blob/main/components/multi-context-table/AGENTS.md).\n',
  );
  writeFileSync(
    join(communityDir, 'components/multi-context-table/AGENTS.md'),
    'Use `community/multi-context-table` (paired with `community/game-turn-ux`).\n',
  );
  mkdirSync(join(communityDir, 'components/multi-context-table/media'), { recursive: true });
  writeFileSync(join(communityDir, 'components/multi-context-table/media/cover.webp'), Buffer.from('cover-bytes'));
  mkdirSync(join(communityDir, 'components/multi-context-table/src'), { recursive: true });
  writeFileSync(join(communityDir, 'components/multi-context-table/src/index.mjs'), 'export const source = true;\n');
  mkdirSync(join(communityDir, 'components/multi-context-table/templates'), { recursive: true });
  writeFileSync(join(communityDir, 'components/multi-context-table/templates/helper.mjs'), 'export const helper = true;\n');
  const barrierDist = Buffer.from('export const barrier = 1;\n');
  writeFileSync(join(communityDir, 'components/game-barrier/dist/index.mjs'), barrierDist);
  writeFileSync(
    join(communityDir, 'components/game-barrier/component.json'),
    JSON.stringify(makeManifest({ id: 'community/game-barrier', version: '1.1.5', distBytes: barrierDist }), null, 2) + '\n',
  );
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'seed community releases');
  const headSha = git(communityDir, 'rev-parse', 'HEAD');
  git(communityDir, 'tag', 'multi-context-table@1.2.0');
  git(communityDir, 'tag', 'game-barrier@1.1.5');

  return { officialDir, communityDir, headSha, newDist };
}

test('promotes a core component tag with byte-identical dist and mechanical id/dep rewrite', async (t) => {
  const { officialDir, communityDir, headSha, newDist } = createFixtures(t);
  const res = await promoteFromCommunity({
    spec: 'multi-context-table@1.2.0',
    communityRepo: communityDir,
    targetRoot: officialDir,
  });

  assert.equal(res.name, 'multi-context-table');
  assert.equal(res.version, '1.2.0');
  assert.equal(res.communityCommit, headSha);
  assert.match(res.commitMessage, new RegExp(`Promoted-From: hearthroom/components-community@${headSha} \\(tag: multi-context-table@1\\.2\\.0\\)`));

  const promotedManifest = JSON.parse(readFileSync(join(officialDir, 'components/multi-context-table/component.json'), 'utf8'));
  assert.equal(promotedManifest.id, 'official/multi-context-table');
  assert.equal(promotedManifest.version, '1.2.0');
  assert.deepEqual(promotedManifest.requires.components, { 'official/game-core': '^1.0.8' });

  const promotedDist = readFileSync(join(officialDir, 'components/multi-context-table/dist/index.mjs'));
  assert.equal(sha256(promotedDist), sha256(newDist));

  const readme = readFileSync(join(officialDir, 'components/multi-context-table/README.md'), 'utf8');
  assert.ok(readme.includes('official/multi-context-table'));
  assert.ok(readme.includes('official/game-core'));
  assert.ok(readme.includes('community/game-core-helpers'), 'core-prefixed non-core component name stays community/*');
  assert.ok(readme.includes('community/game-turn-ux'), 'non-core community refs stay community/*');
  assert.ok(readme.includes('https://github.com/hearthroom/components/blob/main/components/multi-context-table/AGENTS.md'), 'core notes link points at the official repository');
  assert.ok(readme.includes('https://github.com/hearthroom/components/blob/main/components/multi-context-table/AGENTS.md'), 'core notes link points at the official repository');

  const index = JSON.parse(readFileSync(join(officialDir, 'hearthroom-index.json'), 'utf8'));
  const entry = index.components.find((c) => c.id === 'official/multi-context-table');
  assert.equal(entry?.version, '1.2.0');
});

test('rejects non-core component, non-advancing version, non-MIT license, non-core dependency, and dist hash mismatch', async (t) => {
  const { officialDir, communityDir } = createFixtures(t);

  await assert.rejects(
    () => promoteFromCommunity({ spec: 'game-barrier@1.1.5', communityRepo: communityDir, targetRoot: officialDir }),
    /not an official core component/i,
  );

  // Older/equal version rejected
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.1.0', distBytes: Buffer.from('x') }), null, 2) + '\n',
  );
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'same version');
  git(communityDir, 'tag', 'multi-context-table@1.1.0');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.1.0', communityRepo: communityDir, targetRoot: officialDir }),
    /must be newer than current official version 1\.1\.0/i,
  );

  // Non-MIT license rejected
  const apacheDist = Buffer.from('export const v = "1.2.1";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), apacheDist);
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.2.1', license: 'Apache-2.0', distBytes: apacheDist }), null, 2) + '\n',
  );
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'apache license');
  git(communityDir, 'tag', 'multi-context-table@1.2.1');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.2.1', communityRepo: communityDir, targetRoot: officialDir }),
    /MIT/,
  );

  // Non-core dependency rejected
  const badDepDist = Buffer.from('export const v = "1.2.2";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), badDepDist);
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.2.2', deps: { 'community/game-barrier': '^1.1.4' }, distBytes: badDepDist }), null, 2) + '\n',
  );
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'non-core dep');
  git(communityDir, 'tag', 'multi-context-table@1.2.2');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.2.2', communityRepo: communityDir, targetRoot: officialDir }),
    /non-core dependency/i,
  );

  // Tampered dist hash rejected
  const badHashDist = Buffer.from('export const v = "1.2.3";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), badHashDist);
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.2.3', distBytes: badHashDist, fileShaOverride: '0'.repeat(64) }), null, 2) + '\n',
  );
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'bad hash');
  git(communityDir, 'tag', 'multi-context-table@1.2.3');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.2.3', communityRepo: communityDir, targetRoot: officialDir }),
    /sha256 mismatch/i,
  );
});

test('supports dryRun and rejects path traversal, symlinks, and leading-zero SemVer', async (t) => {
  const { officialDir, communityDir } = createFixtures(t);

  // dryRun validates without mutating destination
  const dry = await promoteFromCommunity({
    spec: 'multi-context-table@1.2.0',
    communityRepo: communityDir,
    targetRoot: officialDir,
    dryRun: true,
  });
  assert.equal(dry.dryRun, true);
  assert.equal(JSON.parse(readFileSync(join(officialDir, 'components/multi-context-table/component.json'), 'utf8')).version, '1.1.0');

  // Leading-zero SemVer rejected
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@01.2.0', communityRepo: communityDir, targetRoot: officialDir }),
    /Invalid SemVer/i,
  );

  // Path traversal in manifest.files rejected
  const travDist = Buffer.from('export const v = "1.2.4";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), travDist);
  const travManifest = makeManifest({ id: 'community/multi-context-table', version: '1.2.4', distBytes: travDist });
  travManifest.files.push({ path: '../../outside.txt', bytes: 1, sha256: sha256(Buffer.from('x')), license: 'MIT' });
  writeFileSync(join(communityDir, 'components/multi-context-table/component.json'), JSON.stringify(travManifest, null, 2) + '\n');
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'path traversal manifest');
  git(communityDir, 'tag', 'multi-context-table@1.2.4');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.2.4', communityRepo: communityDir, targetRoot: officialDir }),
    /Unsafe file path/i,
  );

  // Symlink in component dir rejected
  const symDist = Buffer.from('export const v = "1.2.5";\n');
  writeFileSync(join(communityDir, 'components/multi-context-table/dist/index.mjs'), symDist);
  writeFileSync(
    join(communityDir, 'components/multi-context-table/component.json'),
    JSON.stringify(makeManifest({ id: 'community/multi-context-table', version: '1.2.5', distBytes: symDist }), null, 2) + '\n',
  );
  symlinkSync('index.mjs', join(communityDir, 'components/multi-context-table/dist/alias.mjs'));
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'symlink in dist');
  git(communityDir, 'tag', 'multi-context-table@1.2.5');
  await assert.rejects(
    () => promoteFromCommunity({ spec: 'multi-context-table@1.2.5', communityRepo: communityDir, targetRoot: officialDir }),
    /Symlinks are not allowed/i,
  );
});

test('keeps the official integration test and leaves source and unit tests in the community repo', async (t) => {
  const { officialDir, communityDir, newDist } = createFixtures(t);
  // The official repo's integration test finds its neighbours in this repo, the community one
  // in the community repo, so promoting must not swap one for the other.
  const officialTest = Buffer.from("import { createTurnUx } from '../../../official-neighbour.mjs';\n");
  mkdirSync(join(officialDir, 'components/multi-context-table/test'), { recursive: true });
  writeFileSync(join(officialDir, 'components/multi-context-table/test/integration.test.mjs'), officialTest);
  mkdirSync(join(communityDir, 'components/multi-context-table/test'), { recursive: true });
  writeFileSync(join(communityDir, 'components/multi-context-table/test/integration.test.mjs'), "import { createTurnUx } from '../../game-turn-ux/src/index.mjs';\n");
  writeFileSync(join(communityDir, 'components/multi-context-table/test/table.test.mjs'), 'export const unit = 2;\n');
  git(communityDir, 'add', '.');
  git(communityDir, 'commit', '-m', 'tests');
  const manifest = JSON.parse(readFileSync(join(communityDir, 'components/multi-context-table/component.json'), 'utf8'));
  manifest.version = '1.2.1';
  writeFileSync(join(communityDir, 'components/multi-context-table/component.json'), JSON.stringify(manifest, null, 2) + '\n');
  git(communityDir, 'commit', '-am', '1.2.1');
  git(communityDir, 'tag', 'multi-context-table@1.2.1');

  await promoteFromCommunity({ spec: 'multi-context-table@1.2.1', communityRepo: communityDir, targetRoot: officialDir });

  const dest = join(officialDir, 'components/multi-context-table');
  const kept = readFileSync(join(dest, 'test/integration.test.mjs'));
  assert.equal(sha256(kept), sha256(officialTest), 'the official integration test is unchanged');
  assert.equal(existsSync(join(dest, 'test/table.test.mjs')), false, 'community unit tests stay in the community repo');
  assert.equal(existsSync(join(dest, 'src')), false, 'community source stays in the community repo');
  assert.equal(existsSync(join(dest, 'templates')), false, 'community templates stay in the community repo');
  assert.equal(sha256(readFileSync(join(dest, 'dist/index.mjs'))), sha256(newDist), 'published dist comes from the tag');
  assert.equal(readFileSync(join(dest, 'media/cover.webp'), 'utf8'), 'cover-bytes', 'catalog media comes from the tag');
  assert.ok(existsSync(join(dest, 'README.md')), 'README comes from the tag');
  assert.ok(existsSync(join(dest, 'AGENTS.md')), 'agent guide comes from the tag');
});

test('official doc rewrite speaks as official and keeps community-only source pointers named', () => {
  const en = rewriteOfficialDocs('game-core', 'README.md', [
    '# Game rules and saves',
    '',
    'A card keeps either this community version or `official/game-core`, not both. Other components work with either one (`hearthroom` 0.13.43 or later).',
    '',
    'A new card made with `hearthroom game init` already includes the official version, so there is nothing to install. To switch to the community version, just install it; it replaces the official one:',
    '',
    '**1. Create a card and install the component.**',
    '',
    '```sh',
    'hearthroom game init my-game --engine dom --language en',
    'hearthroom component remove official/game-core --dir my-game',
    'hearthroom component add community/game-core --dir my-game',
    '```',
  ].join('\n'));
  assert.ok(en.includes('A card keeps either this official version or `community/game-core`, not both.'));
  assert.ok(en.includes('For an older card without it, or to go back from the community version, run this. It replaces the community one:'));
  assert.ok(en.includes('**1. Create a card.**'));
  assert.ok(en.includes('hearthroom game init my-game --engine dom --language en'));
  assert.ok(!en.includes('hearthroom component remove official/game-core'));
  assert.ok(!en.includes('hearthroom component add official/game-core'));

  const zh = rewriteOfficialDocs('game-core', 'README.zh-Hant.md', [
    '這個社群版和 `official/game-core` 在同一張卡只能留一個，其他組件搭配哪一個都可以（需要 `hearthroom` 0.13.43 以上）。',
    '',
    '用 `hearthroom game init` 建的新卡已經內附官方版，不用另外安裝。要換成社群版，直接安裝就會取代官方版：',
    '',
    '**1. 建一張新卡，並安裝組件。**',
    '',
    '```sh',
    'hearthroom game init my-game --engine dom --language zh-Hant',
    'hearthroom component remove official/game-core --dir my-game',
    'hearthroom component add community/game-core --dir my-game',
    '```',
  ].join('\n'));
  assert.ok(zh.includes('這個官方版和 `community/game-core` 在同一張卡只能留一個'));
  assert.ok(zh.includes('**1. 建一張新卡。**'));

  const agents = rewriteOfficialDocs('game-core', 'AGENTS.md', [
    "Throw new turn errors through turnError() in src/errors.mjs; a test checks the list.",
    "The component's `npm test` registers the same runtime cases",
    'against source through `registerRuntimeConformance(test, { createGame, hashState })`.',
  ].join('\n'));
  assert.ok(agents.includes("in the community repository's src/errors.mjs"));
  assert.ok(agents.includes("The community repository's `npm test` registers the same runtime cases"));

  const godot = rewriteOfficialDocs('engine-godot', 'README.md', '[three-witness tutorial](../../docs/stage-engines/README.md)');
  assert.ok(godot.includes('https://github.com/hearthroom/components-community/blob/main/docs/stage-engines/README.md'));
  const starter = rewriteOfficialDocs('engine-godot', 'STARTER-CARD.md', 'The [setup script](templates/starter/setup-lantern.mjs) runs once');
  assert.ok(starter.includes('https://github.com/hearthroom/components-community/blob/main/components/engine-godot/templates/starter/setup-lantern.mjs'));
});
