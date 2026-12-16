import { fileURLToPath } from 'node:url';

const origin = 'https://sukisuki.ai';
const source = 'github:hearthroom/components';
const number = '(?:0|[1-9][0-9]*)';
const prereleaseId = `(?:${number}|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*)`;
const buildId = '[0-9a-zA-Z-]+';
const version = `${number}\\.${number}\\.${number}(?:-${prereleaseId}(?:\\.${prereleaseId})*)?(?:\\+${buildId}(?:\\.${buildId})*)?`;
const releaseRef = new RegExp(`^refs/tags/([a-z0-9-]{2,48})@(${version})$`);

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
    console.log(await indexOfficial({
      ref: process.env.GITHUB_REF,
      commit: process.env.GAME_COMPONENT_COMMIT,
      key: process.env.GAME_COMPONENT_INDEX_KEY,
    }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
