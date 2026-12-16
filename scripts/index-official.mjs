import { setTimeout as delay } from 'node:timers/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const origin = 'https://sukisuki.ai';
const repository = 'hearthroom/components';
const source = `github:${repository}`;
const number = '(?:0|[1-9][0-9]*)';
const prereleaseId = `(?:${number}|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*)`;
const buildId = '[0-9a-zA-Z-]+';
const version = `${number}\\.${number}\\.${number}(?:-${prereleaseId}(?:\\.${prereleaseId})*)?(?:\\+${buildId}(?:\\.${buildId})*)?`;
const releaseRef = new RegExp(`^refs/tags/([a-z0-9-]{2,48})@(${version})(?![\\s\\S])`);

function gitCommand(...args) {
  return execFileSync('git', args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function resolveIndexTarget({ event, ref, tag, sha }, git = gitCommand) {
  if (event === 'push' || event === 'schedule') {
    if (ref === 'refs/heads/main') return { ref, commit: git('rev-parse', '--verify', 'HEAD^{commit}') };
    if (!releaseRef.test(ref)) throw new Error('invalid release tag');
    const commit = git('rev-parse', '--verify', ref + '^{commit}');
    if (commit !== sha) throw new Error('release tag moved');
    return { ref, commit };
  }
  if (event !== 'workflow_dispatch' || ref !== 'refs/heads/main') throw new Error('manual indexing requires main');

  const tagRef = `refs/tags/${tag}`;
  if (!releaseRef.test(tagRef)) throw new Error('invalid release tag');
  try {
    git('fetch', '--no-tags', `https://github.com/${repository}.git`, tagRef);
    return { ref: tagRef, commit: git('rev-parse', '--verify', 'FETCH_HEAD^{commit}') };
  } catch {
    throw new Error('could not resolve release tag');
  }
}

export async function indexOfficial({ ref, commit, key, languages = [] }, request = fetch, wait = delay) {
  const snapshot = ref === 'refs/heads/main';
  const tag = releaseRef.exec(ref);
  if (!snapshot && !tag) return 'index skipped for unrelated ref';

  if (!/^(?!0{40}$)[0-9a-f]{40}$/.test(commit)) throw new Error('invalid commit');
  if (!key) throw new Error('missing GAME_COMPONENT_INDEX_KEY');

  const path = snapshot ? '/internal/components/index-source/official' : '/internal/components/index-official';
  const body = { source, commit };
  if (tag) {
    body.component = tag[1];
    body.version = tag[2];
    if (languages.length) body.expectedReadmes = languages;
  }

  let response;
  const pauses = [0, 5000, 20000];
  for (const [attempt, pause] of pauses.entries()) {
    if (pause) await wait(pause);
    try {
      response = await request(origin + path, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Component-Index-Key': key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      response = undefined;
    }
    if (response && response.status < 500 && response.status !== 429) break;
    if (attempt < pauses.length - 1) await response?.body?.cancel().catch(() => {});
  }
  if (!response) throw new Error('catalog request failed');

  const result = await response.json().catch(() => null);
  if (snapshot && response.status === 409) {
    if (result?.error === 'source_commit_changed') return 'source snapshot superseded';
  }
  if (response.status !== 200 && (snapshot || response.status !== 201)) {
    const known = ['github_rate_limited', 'source_unreachable', 'component_source_unreachable',
      'component_version_conflict', 'component_manifest_invalid', 'source_blocked'];
    const reason = known.includes(result?.error) ? ` (${result.error})` : '';
    throw new Error(`Catalog returned HTTP ${response.status}${reason}`);
  }

  if (snapshot) {
    if (result?.name !== 'official' || result.commit !== commit) throw new Error('unexpected catalog response');
    return 'source indexed';
  }
  const id = `official/${body.component}`;
  if (result?.id !== id || result.version !== body.version) throw new Error('unexpected catalog response');
  if (result.status !== 'approved' || result.commit !== commit || !Array.isArray(result.readmeLanguages) ||
      languages.some(lang => !result.readmeLanguages.includes(lang))) throw new Error('catalog readback mismatch');
  return `${id}@${body.version} indexed`;
}

function releaseLanguages({ ref, commit }, git) {
  const [, name, version] = releaseRef.exec(ref);
  const index = JSON.parse(git('show', commit + ':hearthroom-index.json'));
  const entry = index.components.find(item => item.id === 'official/' + name && item.version === version);
  if (!entry) throw new Error('release missing from tagged index');
  const files = git('ls-tree', '--name-only', commit + ':' + entry.dir).split('\n');
  return ['default', 'zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'].filter(lang =>
    files.includes(lang === 'default' ? 'README.md' : 'README.' + lang + '.md'));
}

// A main merge publishes source metadata and repairs missed releases. Only
// exact tags authorize a version. A newer untagged manifest is still a draft.
export async function syncOfficial(target, git = gitCommand, submit = indexOfficial) {
  let failures = 0;
  async function register(ref, resolve) {
    try {
      const commit = resolve();
      const languages = ref === 'refs/heads/main' ? [] : releaseLanguages({ ref, commit }, git);
      console.log(await submit({ ref, commit, languages, key: target.key }));
    } catch (error) {
      failures++;
      console.error(`::error::${ref} — ${error.message.split('\n')[0]}`);
    }
  }
  await register(target.ref, () => target.commit);
  if (target.ref === 'refs/heads/main') {
    const tags = new Set(git('tag', '--list').split('\n'));
    const index = JSON.parse(git('show', target.commit + ':hearthroom-index.json'));
    for (const { id, version } of index.components) {
      const tag = id.slice('official/'.length) + '@' + version;
      const ref = 'refs/tags/' + tag;
      if (!id.startsWith('official/') || !releaseRef.test(ref)) throw new Error('invalid official index');
      if (tags.has(tag)) await register(ref, () => git('rev-parse', '--verify', ref + '^{commit}'));
    }
  }
  if (failures) throw new Error(`${failures} catalog registration(s) failed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const target = resolveIndexTarget({
      event: process.env.GITHUB_EVENT_NAME,
      ref: process.env.GITHUB_REF,
      sha: process.env.GITHUB_SHA,
      tag: process.env.GAME_COMPONENT_TAG,
    });
    await syncOfficial({ ...target, key: process.env.GAME_COMPONENT_INDEX_KEY });
  } catch (error) {
    console.error('::error::' + error.message.split('\n')[0]);
    process.exitCode = 1;
  }
}
