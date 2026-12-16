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

test('a push uses the checked-out commit even if its tag has moved subsequently', () => {
  const ref = 'refs/tags/game-core@1.0.0';
  const git = (...args) => {
    assert.deepEqual(args, ['rev-parse', '--verify', 'HEAD^{commit}']);
    return commit;
  };
  assert.deepEqual(resolveIndexTarget({ event: 'push', ref }, git), { ref, commit });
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
  const item = { id: 'official/game-core', version: '1.0.0-rc.1+build.4' };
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
