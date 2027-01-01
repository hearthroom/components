#!/usr/bin/env node
// Verifies every official core component's published files and catalog media are byte
// for byte the files at the matching community release tag. The comparison reads the
// tag commit directly; manifest hashes or the community working tree are not trusted.
//
// Usage:
//   node scripts/verify-promoted.mjs [--community-repo <local-path>] [--target-root <dir>]

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CORE_COMPONENTS } from './promote-from-community.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function safeRelativePath(relPath) {
  if (typeof relPath !== 'string' || relPath.length === 0 || relPath.startsWith('/') || relPath.includes('\\') || /[\x00-\x1f]/.test(relPath)) {
    throw new Error(`Unsafe file path in manifest: "${relPath}"`);
  }
  const segments = relPath.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`Unsafe file path in manifest: "${relPath}"`);
  }
  return relPath;
}

function gitBytes(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
}

function tagCommitFor(repo, tag) {
  try {
    const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (/^[a-f0-9]{40}$/.test(commit)) return commit;
  } catch { /* fall through */ }
  throw new Error(`Tag ${tag} not found in community repository ${repo}`);
}

function taggedFile(repo, commit, relPath) {
  const clean = safeRelativePath(relPath);
  try {
    return gitBytes(repo, 'show', `${commit}:${clean}`);
  } catch {
    throw new Error(`File ${clean} is missing at tag commit ${commit}`);
  }
}

export function verifyPromotedComponents({
  targetRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  communityRepo = process.env.HEARTHROOM_COMMUNITY_COMPONENTS_DIR || path.resolve(targetRoot, '..', 'components-community'),
  components = CORE_COMPONENTS,
} = {}) {
  if (!existsSync(path.join(communityRepo, '.git')) && !existsSync(path.join(communityRepo, 'HEAD'))) {
    throw new Error(`Community repository not found at ${communityRepo} (set HEARTHROOM_COMMUNITY_COMPONENTS_DIR or pass --community-repo)`);
  }
  const results = [];
  for (const name of components) {
    const componentDir = path.join(targetRoot, 'components', name);
    const manifestPath = path.join(componentDir, 'component.json');
    if (!existsSync(manifestPath)) throw new Error(`components/${name}/component.json is missing`);
    const official = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (official.id !== `official/${name}`) throw new Error(`components/${name}/component.json has id ${official.id}, expected official/${name}`);
    if (typeof official.version !== 'string' || !official.version) throw new Error(`components/${name}/component.json has no version`);
    const tag = `${name}@${official.version}`;
    const communityCommit = tagCommitFor(communityRepo, tag);

    let tagManifestBytes;
    try {
      tagManifestBytes = gitBytes(communityRepo, 'show', `${communityCommit}:components/${name}/component.json`);
    } catch {
      throw new Error(`components/${name}/component.json is missing at tag ${tag}`);
    }
    const community = JSON.parse(tagManifestBytes.toString('utf8'));
    if (community.id !== `community/${name}`) throw new Error(`Tag ${tag} manifest has id ${community.id}, expected community/${name}`);
    if (community.version !== official.version) throw new Error(`Tag ${tag} manifest has version ${community.version}, expected ${official.version}`);

    const officialPaths = (official.files || []).map((f) => safeRelativePath(f.path)).sort();
    const communityPaths = (community.files || []).map((f) => safeRelativePath(f.path)).sort();
    if (JSON.stringify(officialPaths) !== JSON.stringify(communityPaths)) {
      throw new Error(`components/${name}/component.json files list does not match tag ${tag}`);
    }
    const files = [];
    for (const file of [...official.files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
      const clean = safeRelativePath(file.path);
      const tagBytes = taggedFile(communityRepo, communityCommit, `components/${name}/${clean}`);
      const tagHash = sha256(tagBytes);
      if (file.bytes !== tagBytes.length || file.sha256 !== tagHash) {
        throw new Error(`components/${name}/${clean} manifest entry (bytes ${file.bytes}, sha256 ${file.sha256}) does not match tag ${tag} bytes (${tagBytes.length}, ${tagHash})`);
      }
      const officialBytes = readFileSync(path.join(componentDir, clean));
      if (Buffer.compare(officialBytes, tagBytes) !== 0) {
        throw new Error(`components/${name}/${clean} does not match community tag ${tag} (${sha256(officialBytes)} != ${tagHash})`);
      }
      files.push({ path: clean, bytes: tagBytes.length, sha256: tagHash });
    }

    const mediaPaths = new Set();
    for (const candidate of [official.cover, ...(official.screenshots || []), community.cover, ...(community.screenshots || [])]) {
      if (typeof candidate === 'string' && candidate) mediaPaths.add(safeRelativePath(candidate));
    }
    const media = [];
    for (const clean of [...mediaPaths].sort()) {
      let tagBytes;
      try {
        tagBytes = taggedFile(communityRepo, communityCommit, `components/${name}/${clean}`);
      } catch {
        if (!existsSync(path.join(componentDir, clean))) continue;
        throw new Error(`components/${name}/${clean} exists officially but not at tag ${tag}`);
      }
      const officialPath = path.join(componentDir, clean);
      if (!existsSync(officialPath)) throw new Error(`components/${name}/${clean} is missing in the official component`);
      const officialBytes = readFileSync(officialPath);
      const tagHash = sha256(tagBytes);
      if (Buffer.compare(officialBytes, tagBytes) !== 0) {
        throw new Error(`components/${name}/${clean} does not match community tag ${tag} (${sha256(officialBytes)} != ${tagHash})`);
      }
      media.push({ path: clean, bytes: tagBytes.length, sha256: tagHash });
    }
    results.push({ name, version: official.version, tag, communityCommit, files, media });
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: {
      'community-repo': { type: 'string' },
      'target-root': { type: 'string' },
    },
  });
  try {
    const results = verifyPromotedComponents({
      ...(values['community-repo'] ? { communityRepo: path.resolve(values['community-repo']) } : {}),
      ...(values['target-root'] ? { targetRoot: path.resolve(values['target-root']) } : {}),
    });
    for (const result of results) {
      console.log(`ok   ${result.name} ${result.version}: ${result.files.length} files, ${result.media.length} media match ${result.tag} at ${result.communityCommit.slice(0, 12)}`);
    }
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    process.exit(1);
  }
}
