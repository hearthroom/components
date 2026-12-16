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

export function resolveIndexTarget({ event, ref, tag }, git = gitCommand) {
  if (event === 'push') return { ref, commit: git('rev-parse', '--verify', 'HEAD^{commit}') };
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

export async function indexOfficial({ ref, commit, key }, request = fetch) {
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
  }

  let response;
  try {
    response = await request(origin + path, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Component-Index-Key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error('catalog request failed');
  }

  if (snapshot && response.status === 409) {
    const result = await response.json().catch(() => null);
    if (result?.error === 'source_commit_changed') return 'source snapshot superseded';
  }
  if (response.status !== 200 && (snapshot || response.status !== 201)) {
    throw new Error(`Catalog returned HTTP ${response.status}`);
  }

  const result = await response.json().catch(() => null);
  if (snapshot) {
    if (result?.name !== 'official' || result.commit !== commit) throw new Error('unexpected catalog response');
    return 'source indexed';
  }
  const id = `official/${body.component}`;
  if (result?.id !== id || result.version !== body.version) throw new Error('unexpected catalog response');
  return `${id}@${body.version} indexed`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === 'target') {
      const { ref, commit } = resolveIndexTarget({
        event: process.env.GITHUB_EVENT_NAME,
        ref: process.env.GITHUB_REF,
        tag: process.env.GAME_COMPONENT_TAG,
      });
      console.log(`ref=${ref}\ncommit=${commit}`);
    } else {
      console.log(await indexOfficial({
        ref: process.env.GAME_COMPONENT_REF,
        commit: process.env.GAME_COMPONENT_COMMIT,
        key: process.env.GAME_COMPONENT_INDEX_KEY,
      }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
