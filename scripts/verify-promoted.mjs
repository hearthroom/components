#!/usr/bin/env node
// Verifies every official core component's published files and catalog media are byte
// for byte the files at the matching community release tag. The comparison reads the
// tag commit directly; manifest hashes or the community working tree are not trusted.
//
// Usage:
//   node scripts/verify-promoted.mjs [--community-repo <local-path>] [--target-root <dir>]

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CORE_COMPONENTS } from './promote-from-community.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const CORE_SET = new Set(CORE_COMPONENTS);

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

function tagTreeFiles(repo, commit, dir, tag) {
  let out;
  try {
    out = execFileSync('git', ['-C', repo, 'ls-tree', '-r', commit, '--', dir], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return [];
  }
  if (!out) return [];
  return out.split('\n').map((line) => {
    const tab = line.indexOf('\t');
    const mode = line.slice(0, tab).split(/\s+/)[0];
    const full = line.slice(tab + 1);
    if (mode === '120000') throw new Error(`Symlink ${full} is not allowed at community tag ${tag}`);
    if (!full.startsWith(`${dir}/`)) throw new Error(`Unexpected path in tag tree: ${full}`);
    return full.slice(dir.length + 1);
  }).sort();
}

function officialTreeFiles(dir, label) {
  if (!existsSync(dir)) return [];
  const files = [];
  const walk = (at, base) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const rel = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) throw new Error(`Symlink ${label}/${rel} is not allowed`);
      if (entry.isDirectory()) walk(path.join(at, entry.name), rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  walk(dir, '');
  return files.sort();
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

function normalizedManifest(manifest) {
  const copy = JSON.parse(JSON.stringify(manifest));
  copy.id = '<normalized>';
  const deps = copy.requires?.components;
  if (deps && typeof deps === 'object' && !Array.isArray(deps)) {
    const normalized = {};
    for (const [dep, range] of Object.entries(deps)) {
      const [source, name, ...rest] = dep.split('/');
      if ((source === 'official' || source === 'community') && CORE_SET.has(name) && rest.length === 0) {
        normalized[`*/${name}`] = range;
      } else {
        normalized[dep] = range;
      }
    }
    copy.requires.components = normalized;
  }
  return copy;
}

function communityMainCommit(repo) {
  try {
    const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (/^[a-f0-9]{40}$/.test(commit)) return commit;
  } catch { /* fall through */ }
  throw new Error(`Community repository ${repo} has no origin/main to check release tags against`);
}

function verifyTreeAgainstTag({ componentDir, componentName, folder, tag, communityRepo, communityCommit, results }) {
  const tagFiles = tagTreeFiles(communityRepo, communityCommit, `components/${componentName}/${folder}`, tag);
  const officialFiles = officialTreeFiles(path.join(componentDir, folder), `components/${componentName}/${folder}`);
  const tagSet = new Set(tagFiles);
  const officialSet = new Set(officialFiles);
  for (const rel of tagFiles) {
    const clean = safeRelativePath(`${folder}/${rel}`);
    if (!officialSet.has(rel)) {
      throw new Error(`components/${componentName}/${clean} is missing in the official component (community tag ${tag})`);
    }
    const tagBytes = taggedFile(communityRepo, communityCommit, `components/${componentName}/${clean}`);
    const tagHash = sha256(tagBytes);
    const officialBytes = readFileSync(path.join(componentDir, clean));
    if (Buffer.compare(officialBytes, tagBytes) !== 0) {
      throw new Error(`components/${componentName}/${clean} does not match community tag ${tag} (${sha256(officialBytes)} != ${tagHash})`);
    }
    results.set(clean, { path: clean, bytes: tagBytes.length, sha256: tagHash });
  }
  for (const rel of officialFiles) {
    if (!tagSet.has(rel)) {
      throw new Error(`components/${componentName}/${folder}/${rel} is not in community tag ${tag}`);
    }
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
  const communityMain = communityMainCommit(communityRepo);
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
    try {
      execFileSync('git', ['-C', communityRepo, 'merge-base', '--is-ancestor', communityCommit, communityMain], {
        stdio: ['ignore', 'ignore', 'ignore'],
      });
    } catch {
      throw new Error(`Tag ${tag} (${communityCommit}) is not an ancestor of community origin/main (${communityMain})`);
    }

    let tagManifestBytes;
    try {
      tagManifestBytes = gitBytes(communityRepo, 'show', `${communityCommit}:components/${name}/component.json`);
    } catch {
      throw new Error(`components/${name}/component.json is missing at tag ${tag}`);
    }
    const community = JSON.parse(tagManifestBytes.toString('utf8'));
    if (community.id !== `community/${name}`) throw new Error(`Tag ${tag} manifest has id ${community.id}, expected community/${name}`);
    if (community.version !== official.version) throw new Error(`Tag ${tag} manifest has version ${community.version}, expected ${official.version}`);
    if (JSON.stringify(stableValue(normalizedManifest(official))) !== JSON.stringify(stableValue(normalizedManifest(community)))) {
      throw new Error(`components/${name}/component.json differs from tag ${tag} outside id and core dependency prefixes`);
    }

    const officialPaths = (official.files || []).map((f) => safeRelativePath(f.path)).sort();
    const communityPaths = (community.files || []).map((f) => safeRelativePath(f.path)).sort();
    if (JSON.stringify(officialPaths) !== JSON.stringify(communityPaths)) {
      throw new Error(`components/${name}/component.json files list does not match tag ${tag}`);
    }
    const fileResults = new Map();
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
      fileResults.set(clean, { path: clean, bytes: tagBytes.length, sha256: tagHash });
    }
    verifyTreeAgainstTag({ componentDir, componentName: name, folder: 'dist', tag, communityRepo, communityCommit, results: fileResults });

    const mediaResults = new Map();
    verifyTreeAgainstTag({ componentDir, componentName: name, folder: 'media', tag, communityRepo, communityCommit, results: mediaResults });
    const mediaPaths = new Set();
    for (const candidate of [official.cover, ...(official.screenshots || []), community.cover, ...(community.screenshots || [])]) {
      if (typeof candidate === 'string' && candidate) mediaPaths.add(safeRelativePath(candidate));
    }
    for (const clean of [...mediaPaths].sort()) {
      if (mediaResults.has(clean)) continue;
      let tagBytes;
      try {
        tagBytes = taggedFile(communityRepo, communityCommit, `components/${name}/${clean}`);
      } catch {
        if (!existsSync(path.join(componentDir, clean))) continue;
        throw new Error(`components/${name}/${clean} exists officially but not at tag ${tag}`);
      }
      const officialPath = path.join(componentDir, clean);
      if (!existsSync(officialPath)) throw new Error(`components/${name}/${clean} is missing in the official component (community tag ${tag})`);
      const officialBytes = readFileSync(officialPath);
      const tagHash = sha256(tagBytes);
      if (Buffer.compare(officialBytes, tagBytes) !== 0) {
        throw new Error(`components/${name}/${clean} does not match community tag ${tag} (${sha256(officialBytes)} != ${tagHash})`);
      }
      mediaResults.set(clean, { path: clean, bytes: tagBytes.length, sha256: tagHash });
    }
    const files = [...fileResults.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const media = [...mediaResults.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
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
