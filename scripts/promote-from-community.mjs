#!/usr/bin/env node
// Manually promotes a verified core component release tag from
// hearthroom/components-community into hearthroom/components on the same SemVer line.
// No scheduling, thresholds, or automation: operators invoke this script explicitly.
// The official component keeps only the published files, dist/, catalog docs and media
// from the tag. Source, unit tests and build inputs stay in the community repository; the
// official test/integration.test.mjs is kept byte for byte when it exists.
//
// Usage:
//   node scripts/promote-from-community.mjs <name>@<version> \
//     [--community-repo <url-or-local-path>] [--target-root <dir>] [--dry-run]

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const CORE_COMPONENTS = Object.freeze([
  'engine-godot',
  'engine-phaser',
  'engine-three',
  'game-core',
  'multi-context-table',
]);

const CORE_SET = new Set(CORE_COMPONENTS);
const OFFICIAL_OWN_TEST = 'test/integration.test.mjs';
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DEFAULT_COMMUNITY_REPO = 'https://github.com/hearthroom/components-community.git';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function parseSemver(version) {
  const m = SEMVER_RE.exec(String(version || ''));
  if (!m) throw new Error(`Invalid SemVer version "${version}" (expected X.Y.Z)`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function parseSpec(spec) {
  const idx = String(spec || '').indexOf('@');
  if (idx <= 0) throw new Error(`Expected <name>@<version>, got "${spec}"`);
  const name = spec.slice(0, idx);
  const version = spec.slice(idx + 1);
  if (!CORE_SET.has(name)) {
    throw new Error(`${name} is not an official core component (allowed: ${CORE_COMPONENTS.join(', ')})`);
  }
  parseSemver(version);
  return { name, version };
}

function rewriteCoreDocRefs(text) {
  let out = text;
  for (const coreName of CORE_COMPONENTS) {
    out = out.replace(new RegExp(`(?<![a-z0-9-])community/${coreName}(?![a-z0-9-])`, 'g'), `official/${coreName}`);
    out = out.replace(
      new RegExp(`https://github\\.com/hearthroom/components-community/blob/main/components/${coreName}/(AGENTS\\.md|README(?:\\.[a-zA-Z-]+)?\\.md)`, 'g'),
      `https://github.com/hearthroom/components/blob/main/components/${coreName}/$1`,
    );
  }
  return out;
}

// The community READMEs describe the community copy and link to files that stay in
// components-community. The official copies keep their own voice and only link to
// files that ship here; these deterministic edits keep promotion reproducible.
const GAME_CORE_README_REWRITES = Object.freeze({
  'README.md': [
    ['A card keeps either this community version or `official/game-core`, not both. Other components work with either one (`hearthroom` 0.13.43 or later).',
     'A card keeps either this official version or `community/game-core`, not both. Other components work with either one (`hearthroom` 0.13.43 or later).'],
    ['A new card made with `hearthroom game init` already includes the official version, so there is nothing to install. To switch to the community version, just install it; it replaces the official one:',
     'A new card made with `hearthroom game init` already includes the official version, so there is nothing to install. For an older card without it, or to go back from the community version, run this. It replaces the community one:'],
  ],
  'README.zh-Hant.md': [
    ['這個社群版和 `official/game-core` 在同一張卡只能留一個，其他組件搭配哪一個都可以（需要 `hearthroom` 0.13.43 以上）。',
     '這個官方版和 `community/game-core` 在同一張卡只能留一個，其他組件搭配哪一個都可以（需要 `hearthroom` 0.13.43 以上）。'],
    ['用 `hearthroom game init` 建的新卡已經內附官方版，不用另外安裝。要換成社群版，直接安裝就會取代官方版：',
     '用 `hearthroom game init` 建的新卡已經內附，不用另外安裝。舊卡沒有，或要從社群版換回官方版，就用這行安裝，會直接取代社群版：'],
  ],
  'README.zh-Hans.md': [
    ['这个社区版和 `official/game-core` 在同一张卡只能留一个，其他组件搭配哪一个都可以（需要 `hearthroom` 0.13.43 以上）。',
     '这个官方版和 `community/game-core` 在同一张卡只能留一个，其他组件搭配哪一个都可以（需要 `hearthroom` 0.13.43 以上）。'],
    ['用 `hearthroom game init` 建的新卡已经自带官方版，不用另外安装。要换成社区版，直接安装就会取代官方版：',
     '用 `hearthroom game init` 建的新卡已经自带，不用另外安装。旧卡没有，或要从社区版换回官方版，就用这行安装，会直接取代社区版：'],
  ],
  'README.ja.md': [
    ['このコミュニティ版と `official/game-core` は、1 枚のカードにどちらか一方だけ入れられます。ほかのコンポーネントはどちらとも組み合わせられます（`hearthroom` 0.13.43 以降が必要です）。',
     'この公式版と `community/game-core` は、1 枚のカードにどちらか一方だけ入れられます。ほかのコンポーネントはどちらとも組み合わせられます（`hearthroom` 0.13.43 以降が必要です）。'],
    ['`hearthroom game init` で作った新しいカードには公式版が最初から入っているので、インストールは不要です。コミュニティ版に切り替えるときは、そのままインストールすれば公式版と入れ替わります。',
     '`hearthroom game init` で作った新しいカードには最初から入っているので、インストールは不要です。入っていない以前のカードに加えるときや、コミュニティ版から公式版に戻すときは、次のコマンドを使います。コミュニティ版は公式版に入れ替わります。'],
  ],
  'README.ko.md': [
    ['이 커뮤니티 버전과 `official/game-core`는 카드 한 장에 하나만 둘 수 있어요. 다른 컴포넌트는 어느 쪽과도 함께 쓸 수 있어요(`hearthroom` 0.13.43 이상 필요).',
     '이 공식 버전과 `community/game-core`는 카드 한 장에 하나만 둘 수 있어요. 다른 컴포넌트는 어느 쪽과도 함께 쓸 수 있어요(`hearthroom` 0.13.43 이상 필요).'],
    ['`hearthroom game init`으로 만든 새 카드에는 공식 버전이 이미 들어 있어서 따로 설치하지 않아도 돼요. 커뮤니티 버전으로 바꾸려면 바로 설치하세요. 공식 버전이 이 버전으로 바뀌어요.',
     '`hearthroom game init`으로 만든 새 카드에는 이미 들어 있어서 따로 설치하지 않아도 돼요. 들어 있지 않은 예전 카드에 넣거나 커뮤니티 버전에서 공식 버전으로 돌아오려면 아래 명령으로 설치하세요. 커뮤니티 버전이 공식 버전으로 바뀌어요.'],
  ],
});

const GAME_CORE_README_FIRST_STEP = Object.freeze({
  'README.md': '**1. Create a card.**',
  'README.zh-Hant.md': '**1. 建一張新卡。**',
  'README.zh-Hans.md': '**1. 新建一张卡。**',
  'README.ja.md': '**1. 新しいカードを作ります。**',
  'README.ko.md': '**1. 새 카드를 만드세요.**',
});

const GAME_CORE_AGENTS_REWRITES = Object.freeze([
  ["Throw new turn errors through turnError() in src/errors.mjs; a test checks the list.",
   "Throw new turn errors through turnError() in the community repository's src/errors.mjs; a test checks the list."],
  ["The component's `npm test` registers the same runtime cases\nagainst source through",
   "The community repository's `npm test` registers the same runtime cases\nagainst source through"],
]);

const ENGINE_GODOT_DOC_REWRITES = Object.freeze({
  'README.md': [[
    '[three-witness tutorial](../../docs/stage-engines/README.md)',
    '[three-witness tutorial](https://github.com/hearthroom/components-community/blob/main/docs/stage-engines/README.md)',
  ]],
  'README.zh-Hant.md': [[
    '[三席推理教學](../../docs/stage-engines/README.zh-Hant.md)',
    '[三席推理教學](https://github.com/hearthroom/components-community/blob/main/docs/stage-engines/README.zh-Hant.md)',
  ]],
  'STARTER-CARD.md': [[
    'The [setup script](templates/starter/setup-lantern.mjs) runs once',
    'The [setup script](https://github.com/hearthroom/components-community/blob/main/components/engine-godot/templates/starter/setup-lantern.mjs) runs once',
  ]],
  'AGENTS.md': [[
    "Use the repository's `templates/starter/setup-lantern.mjs` after export",
    "Use the community repository's `templates/starter/setup-lantern.mjs` after export",
  ]],
});

export function rewriteOfficialDocs(name, rel, text) {
  let out = rewriteCoreDocRefs(text);
  if (name === 'game-core' && GAME_CORE_README_REWRITES[rel]) {
    for (const [from, to] of GAME_CORE_README_REWRITES[rel]) {
      if (!out.includes(from)) throw new Error(`Expected official doc text not found in ${name}/${rel}: ${from.slice(0, 60)}`);
      out = out.replace(from, to);
    }
    const firstStep = /\*\*1\. [^\n]+\*\*\n\n```sh\n(hearthroom game init [^\n]+)\nhearthroom component remove official\/game-core --dir my-game\nhearthroom component add official\/game-core --dir my-game\n```/;
    if (!firstStep.test(out)) throw new Error(`Expected game-core first-step block not found in ${rel}`);
    out = out.replace(firstStep, GAME_CORE_README_FIRST_STEP[rel] + '\n\n```sh\n$1\n```');
  }
  if (name === 'game-core' && rel === 'AGENTS.md') {
    for (const [from, to] of GAME_CORE_AGENTS_REWRITES) {
      if (!out.includes(from)) throw new Error(`Expected official doc text not found in ${name}/${rel}: ${from.slice(0, 60)}`);
      out = out.replace(from, to);
    }
  }
  if (name === 'engine-godot' && ENGINE_GODOT_DOC_REWRITES[rel]) {
    for (const [from, to] of ENGINE_GODOT_DOC_REWRITES[rel]) {
      if (!out.includes(from)) throw new Error(`Expected official doc text not found in ${name}/${rel}: ${from.slice(0, 60)}`);
      out = out.replace(from, to);
    }
  }
  return out;
}

function assertSafeRelativePath(baseDir, relPath) {
  if (typeof relPath !== 'string' || relPath.length === 0 || relPath.startsWith('/') || relPath.includes('\\') || /[\x00-\x1f]/.test(relPath)) {
    throw new Error(`Unsafe file path in manifest: "${relPath}"`);
  }
  const segments = relPath.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`Unsafe file path in manifest: "${relPath}"`);
  }
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(baseDir, relPath);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Path escapes component directory: "${relPath}"`);
  }
  return resolved;
}

async function listFilesRecursive(dir, base = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Symlinks are not allowed in promoted component: ${rel}`);
    }
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(full, rel)));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files.sort();
}

async function hashDistFiles(componentDir) {
  const distDir = path.join(componentDir, 'dist');
  const hashes = {};
  if (!existsSync(distDir)) return hashes;
  for (const rel of await listFilesRecursive(distDir)) {
    const bytes = await readFile(path.join(distDir, rel));
    hashes[`dist/${rel}`] = sha256(bytes);
  }
  return hashes;
}

async function refreshOfficialIndex(targetRoot) {
  const sourcePath = path.join(targetRoot, 'hearthroom-source.json');
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));
  const byKey = (map) => Object.fromEntries(Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const components = [];
  for (const dir of source.components) {
    const m = JSON.parse(await readFile(path.join(targetRoot, dir, 'component.json'), 'utf8'));
    components.push({
      id: m.id,
      version: m.version,
      kind: m.kind,
      engine: m.engine,
      title: byKey(m.title),
      summary: byKey(m.summary),
      ...(Array.isArray(m.keywords) && m.keywords.length ? { keywords: m.keywords } : {}),
      rating: m.rating,
      license: m.license || source.license,
      dir,
    });
  }
  components.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const text = JSON.stringify({ protocol: 1, components }, null, 2) + '\n';
  if (Buffer.byteLength(text) > 512 * 1024) throw new Error('hearthroom-index.json would exceed 512 KiB');
  await writeFile(path.join(targetRoot, 'hearthroom-index.json'), text);
}

export async function promoteFromCommunity({
  spec,
  communityRepo = DEFAULT_COMMUNITY_REPO,
  targetRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  dryRun = false,
}) {
  const { name, version } = parseSpec(spec);
  const tag = `${name}@${version}`;
  const destDir = path.join(targetRoot, 'components', name);
  const currentManifestPath = path.join(destDir, 'component.json');
  if (existsSync(currentManifestPath)) {
    const current = JSON.parse(await readFile(currentManifestPath, 'utf8'));
    if (compareSemver(version, current.version) <= 0) {
      throw new Error(`Target version ${version} must be newer than current official version ${current.version}`);
    }
  }

  const stage = await mkdtemp(path.join(tmpdir(), 'hr-promote-'));
  try {
    let gitRepoDir = communityRepo;
    let cloned = false;
    if (!existsSync(path.join(communityRepo, '.git')) && !existsSync(path.join(communityRepo, 'HEAD'))) {
      gitRepoDir = path.join(stage, 'community-clone');
      execFileSync('git', ['clone', '--depth', '1', '--branch', tag, '--single-branch', communityRepo, gitRepoDir], {
        stdio: 'pipe',
      });
      cloned = true;
    }

    let communityCommit;
    try {
      communityCommit = execFileSync('git', ['-C', gitRepoDir, 'rev-list', '-n', '1', `refs/tags/${tag}`], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
    } catch {
      throw new Error(`Tag ${tag} not found in ${communityRepo}`);
    }
    if (!/^[a-f0-9]{40}$/.test(communityCommit)) {
      throw new Error(`Tag ${tag} did not resolve to a valid commit SHA: "${communityCommit}"`);
    }

    const extractRoot = path.join(stage, 'extracted');
    await mkdir(extractRoot, { recursive: true });
    const tarPath = path.join(stage, 'component.tar');
    try {
      execFileSync('git', ['-C', gitRepoDir, 'archive', '--format=tar', '-o', tarPath, `refs/tags/${tag}`, `components/${name}`], {
        stdio: 'pipe',
      });
    } catch {
      throw new Error(`Component directory components/${name} not found at tag ${tag}`);
    }
    execFileSync('tar', ['-xf', tarPath, '-C', extractRoot]);

    const srcComponentDir = path.join(extractRoot, 'components', name);
    const manifestPath = path.join(srcComponentDir, 'component.json');
    if (!existsSync(manifestPath)) {
      throw new Error(`components/${name}/component.json missing at tag ${tag}`);
    }
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

    if (manifest.id !== `community/${name}`) {
      throw new Error(`Expected manifest id community/${name}, got ${manifest.id}`);
    }
    if (manifest.version !== version) {
      throw new Error(`Expected manifest version ${version}, got ${manifest.version}`);
    }
    if (manifest.license !== 'MIT') {
      throw new Error(`Official components require MIT license, got ${manifest.license}`);
    }
    // Reject symlinks anywhere in the extracted component tree.
    await listFilesRecursive(srcComponentDir);
    if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
      throw new Error(`Component ${name}@${version} manifest.files must be a non-empty array`);
    }
    for (const file of manifest.files) {
      if (file.license && file.license !== 'MIT') {
        throw new Error(`Official component file ${file.path} requires MIT license, got ${file.license}`);
      }
      const absFile = assertSafeRelativePath(srcComponentDir, file.path);
      const st = await lstat(absFile);
      if (st.isSymbolicLink() || !st.isFile()) {
        throw new Error(`Component file ${file.path} must be a regular file`);
      }
      const fileBytes = await readFile(absFile);
      if (typeof file.bytes === 'number' && fileBytes.length !== file.bytes) {
        throw new Error(`File ${file.path} byte size mismatch in tag ${tag}: manifest=${file.bytes}, actual=${fileBytes.length}`);
      }
      const actualSha = sha256(fileBytes);
      if (actualSha !== file.sha256) {
        throw new Error(`File ${file.path} sha256 mismatch in tag ${tag}: manifest=${file.sha256}, actual=${actualSha}`);
      }
    }

    const deps = manifest.requires?.components || {};
    const rewrittenDeps = {};
    for (const [depId, range] of Object.entries(deps)) {
      const parts = depId.split('/');
      const [depSource, depName] = parts;
      if (parts.length !== 2 || (depSource !== 'community' && depSource !== 'official') || !CORE_SET.has(depName)) {
        throw new Error(`Official core component ${name} cannot depend on non-core dependency ${depId}`);
      }
      rewrittenDeps[`official/${depName}`] = range;
    }

    const beforeDistHashes = await hashDistFiles(srcComponentDir);
    if (Object.keys(beforeDistHashes).length === 0) {
      throw new Error(`Component ${name}@${version} has no dist/ files`);
    }

    manifest.id = `official/${name}`;
    manifest.requires = { ...manifest.requires, components: rewrittenDeps };

    const commitMessage = [
      `chore(${name}): promote ${name}@${version} from community`,
      '',
      `Promoted-From: hearthroom/components-community@${communityCommit} (tag: ${tag})`,
    ].join('\n');

    if (dryRun) {
      return { name, version, tag, communityCommit, distHashes: beforeDistHashes, dryRun: true, commitMessage };
    }

    // Copy only what the official source publishes or displays: the manifest's files,
    // everything under dist/ (including bundled licence files), root-level Markdown docs,
    // and catalog media. Source, unit tests and build inputs stay in the community repo.
    const copyPaths = new Set();
    for (const file of manifest.files) copyPaths.add(file.path);
    for (const rel of await listFilesRecursive(path.join(srcComponentDir, 'dist'))) copyPaths.add(`dist/${rel}`);
    for (const entry of await readdir(srcComponentDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) copyPaths.add(entry.name);
    }
    const mediaDir = path.join(srcComponentDir, 'media');
    if (existsSync(mediaDir)) {
      const mediaInfo = await lstat(mediaDir);
      if (mediaInfo.isDirectory()) for (const rel of await listFilesRecursive(mediaDir)) copyPaths.add(`media/${rel}`);
    }
    for (const extra of [manifest.cover, ...(manifest.screenshots || [])]) {
      if (typeof extra === 'string' && existsSync(path.join(srcComponentDir, extra))) {
        const info = await lstat(path.join(srcComponentDir, extra));
        if (info.isFile()) copyPaths.add(extra);
      }
    }
    const copiedPaths = [...copyPaths].sort();

    // The official integration test stays: it loads its neighbours from this repo, the
    // community one from the community repo, so the tag's copy would fail here.
    const officialOwn = path.join(destDir, OFFICIAL_OWN_TEST);
    const keptTest = existsSync(officialOwn) ? await readFile(officialOwn) : null;
    await rm(destDir, { recursive: true, force: true });
    for (const rel of copiedPaths) {
      const from = assertSafeRelativePath(srcComponentDir, rel);
      const to = assertSafeRelativePath(destDir, rel);
      await mkdir(path.dirname(to), { recursive: true });
      await cp(from, to);
    }
    if (keptTest) {
      await mkdir(path.dirname(officialOwn), { recursive: true });
      await writeFile(officialOwn, keptTest);
    }
    await writeFile(path.join(destDir, 'component.json'), JSON.stringify(manifest, null, 2) + '\n');

    const publishedPaths = new Set(manifest.files.map((file) => file.path));
    for (const rel of copiedPaths) {
      // Only root-level documentation is rewritten; published files and dist/ stay byte-identical.
      if (rel.includes('/') || !rel.endsWith('.md') || publishedPaths.has(rel)) continue;
      const mdPath = path.join(destDir, rel);
      const orig = await readFile(mdPath, 'utf8');
      const next = rewriteOfficialDocs(name, rel, orig);
      if (next !== orig) await writeFile(mdPath, next);
    }

    const afterDistHashes = await hashDistFiles(destDir);
    const beforeKeys = Object.keys(beforeDistHashes).sort();
    const afterKeys = Object.keys(afterDistHashes).sort();
    if (beforeKeys.length !== afterKeys.length || beforeKeys.some((k, i) => k !== afterKeys[i] || beforeDistHashes[k] !== afterDistHashes[k])) {
      throw new Error(`dist/ SHA-256 verification failed after copying ${name}@${version}`);
    }

    await refreshOfficialIndex(targetRoot);
    return { name, version, tag, communityCommit, distHashes: afterDistHashes, dryRun: false, commitMessage, cloned };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'community-repo': { type: 'string', default: DEFAULT_COMMUNITY_REPO },
      'target-root': { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  if (positionals.length !== 1) {
    console.error('Usage: node scripts/promote-from-community.mjs <name>@<version> [--community-repo <repo>] [--target-root <dir>] [--dry-run]');
    process.exit(2);
  }
  const result = await promoteFromCommunity({
    spec: positionals[0],
    communityRepo: values['community-repo'],
    ...(values['target-root'] ? { targetRoot: path.resolve(values['target-root']) } : {}),
    dryRun: values['dry-run'],
  });
  console.log(JSON.stringify(result, null, 2));
}
