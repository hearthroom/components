import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexOfficial, resolveIndexTarget } from '../scripts/index-official.mjs';

const commit = '1'.repeat(40);
const key = 'fixture-index-key';
const input = (ref) => ({ ref, commit, key });
const reply = (response, calls = []) => async (url, request) => {
  calls.push({ url, ...request, body: JSON.parse(request.body) });
  return response();
};

test('manual indexing resolves an existing exact tag from a workflow on main', () => {
  const calls = [];
  const git = (...args) => { calls.push(args); return commit; };
  const target = resolveIndexTarget({ event: 'workflow_dispatch', ref: 'refs/heads/main', tag: 'engine-phaser@1.0.1' }, git);
  assert.deepEqual(target, { ref: 'refs/tags/engine-phaser@1.0.1', commit });
  assert.deepEqual(calls, [
    ['fetch', '--no-tags', 'https://github.com/hearthroom/components.git', 'refs/tags/engine-phaser@1.0.1'],
    ['rev-parse', '--verify', 'FETCH_HEAD^{commit}'],
  ]);
});

test('manual indexing rejects non-release tags and workflow runs outside main before using Git', () => {
  const noGit = () => assert.fail('unexpected Git command');
  const input = { event: 'workflow_dispatch', ref: 'refs/heads/main', tag: 'engine-three@1.0.0' };
  assert.throws(() => resolveIndexTarget({ ...input, ref: 'refs/heads/topic' }, noGit), /requires main/);
  for (const tag of ['', 'main', 'refs/tags/engine-three@1.0.0', 'engine-three@1.0.0\n', 'engine-three@1.0.0\nother=x']) {
    assert.throws(() => resolveIndexTarget({ ...input, tag }, noGit), /invalid release tag/);
  }
  assert.throws(() => resolveIndexTarget(input, () => { throw new Error('Git error'); }), /could not resolve release tag/);
});

test('a tag must still point at the pushed commit when main runs the job', () => {
  const ref = 'refs/tags/game-core@1.0.0';
  const git = (...args) => {
    assert.deepEqual(args, ['rev-parse', '--verify', ref + '^{commit}']);
    return commit;
  };
  assert.throws(() => resolveIndexTarget({ event: 'push', ref, sha: '2'.repeat(40) }, git), /moved/);
  assert.deepEqual(resolveIndexTarget({ event: 'push', ref, sha: commit }, git), { ref, commit });
});

test('a main push submits the exact official source snapshot', async () => {
  const calls = [];
  const request = reply(() => Response.json({ name: 'official', commit }), calls);
  assert.equal(await indexOfficial(input('refs/heads/main'), request), 'source indexed');
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, 'https://sukisuki.ai/internal/components/index-source/official');
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'error');
  assert.equal(call.headers['X-Component-Index-Key'], key);
  assert.deepEqual(call.body, { source: 'github:hearthroom/components', commit });
});

test('a version tag registers the same payload on an idempotent retry', async () => {
  const calls = [];
  const item = { id: 'official/game-core', version: '1.0.0-rc.1+build.4', status: 'approved', commit, readmeLanguages: [] };
  const tag = input('refs/tags/game-core@1.0.0-rc.1+build.4');
  for (const status of [201, 200]) {
    const request = reply(() => Response.json(item, { status }), calls);
    assert.equal(await indexOfficial(tag, request), 'official/game-core@1.0.0-rc.1+build.4 indexed');
  }
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url, 'https://sukisuki.ai/internal/components/index-official');
    assert.deepEqual(call.body, { source: 'github:hearthroom/components', component: 'game-core', version: item.version, commit });
  }
});

test('only the expected stale snapshot conflict is skipped', async () => {
  const stale = () => Response.json({ error: 'source_commit_changed' }, { status: 409 });
  assert.equal(await indexOfficial(input('refs/heads/main'), reply(stale)), 'source snapshot superseded');
  await assert.rejects(indexOfficial(input('refs/tags/game-core@1.0.0'), reply(stale)), /HTTP 409/);
  const denied = () => Response.json({ error: key }, { status: 401 });
  await assert.rejects(indexOfficial(input('refs/heads/main'), reply(denied)), { message: 'Catalog returned HTTP 401' });
});

test('ignores unrelated refs and rejects invalid configuration before network access', async () => {
  const noNetwork = () => assert.fail('unexpected request');
  for (const ref of ['refs/heads/topic', 'refs/tags/docs@draft', 'refs/tags/core@01.2.3']) {
    assert.equal(await indexOfficial(input(ref), noNetwork), 'index skipped for unrelated ref');
  }
  await assert.rejects(indexOfficial({ ...input('refs/heads/main'), key: '' }, noNetwork), /missing GAME_COMPONENT_INDEX_KEY/);
  await assert.rejects(indexOfficial({ ...input('refs/heads/main'), commit: '0'.repeat(40) }, noNetwork), /invalid commit/);
});

test('requires the response to identify the exact snapshot or released version', async () => {
  const page = () => new Response('<html>app</html>');
  const newer = () => Response.json({ name: 'official', commit: '2'.repeat(40) });
  const otherVersion = () => Response.json({ id: 'official/game-core', version: '2.0.0' });
  await assert.rejects(indexOfficial(input('refs/heads/main'), reply(page)), /unexpected catalog response/);
  await assert.rejects(indexOfficial(input('refs/heads/main'), reply(newer)), /unexpected catalog response/);
  await assert.rejects(indexOfficial(input('refs/tags/game-core@1.0.0'), reply(otherVersion)), /unexpected catalog response/);
});

test('main reconciles current tagged releases even when the snapshot fails, never registering an untagged version', async () => {
  const { syncOfficial } = await import('../scripts/index-official.mjs');
  const refs = [];
  const index = { components: ['demo', 'next', 'other'].map(name => ({ id: 'official/' + name, version: '1.0.0', dir: 'components/' + name })) };
  const git = (cmd, ...args) => {
    if (cmd === 'show') return JSON.stringify(index);
    if (cmd === 'tag') return 'demo@1.0.0\nnext@0.9.0\nother@1.0.0';
    if (cmd === 'rev-parse') return '2'.repeat(40);
    if (cmd === 'ls-tree') return 'README.md\nREADME.ja.md';
    assert.fail(cmd);
  };
  const submit = async target => {
    refs.push(target.ref);
    if (target.ref === 'refs/heads/main') throw new Error('snapshot unavailable');
    assert.equal(target.commit, '2'.repeat(40));
    assert.deepEqual(target.languages, ['default', 'ja']);
    if (target.ref.includes('demo')) throw new Error('failed');
  };
  await assert.rejects(syncOfficial(input('refs/heads/main'), git, submit), /2 .*failed/);
  assert.deepEqual(refs, ['refs/heads/main', 'refs/tags/demo@1.0.0', 'refs/tags/other@1.0.0']);
});

test('checks durable approved release, pinned commit and README languages on insert and retry', async () => {
  const target = { ...input('refs/tags/demo@1.0.0'), languages: ['default', 'ko'] };
  const item = { id: 'official/demo', version: '1.0.0', status: 'approved', commit, readmeLanguages: ['default','ko'] };
  for (const change of [{ commit: '2'.repeat(40) }, { status: 'delisted' }, { readmeLanguages: ['default'] }]) {
    await assert.rejects(indexOfficial(target, reply(() => Response.json({ ...item, ...change }))), /readback/);
  }
  const calls = [];
  assert.match(await indexOfficial(target, reply(() => Response.json(item), calls)), /indexed/);
  assert.deepEqual(calls[0].body.expectedReadmes, ['default', 'ko']);
});

test('bounded retry for transient failures only', async () => {
  const calls = [];
  const target = input('refs/heads/main');
  const transient = reply(() => calls.length === 1 ? new Response(null, { status: 503 }) : Response.json({name:'official',commit}), calls);
  assert.equal(await indexOfficial(target, transient, async () => {}), 'source indexed');
  assert.equal(calls.length, 2);
  calls.length = 0;
  await assert.rejects(indexOfficial(target, reply(() => new Response(null, {status: 503}), calls), async () => {}), /503/);
  assert.equal(calls.length, 3);
  calls.length = 0;
  await assert.rejects(indexOfficial(target, reply(() => new Response(null, {status: 401}), calls)), /401/);
  assert.equal(calls.length, 1);
});

test('a 503 reports only the allowlisted Worker reason, never the upstream payload', async () => {
  for (const [error, expected] of [['github_rate_limited', ' (github_rate_limited)'], [key, '']]) {
    const request = reply(() => Response.json({ error, detail: key }, { status: 503 }));
    await assert.rejects(indexOfficial(input('refs/heads/main'), request, async () => {}),
      { message: 'Catalog returned HTTP 503' + expected });
  }
});
