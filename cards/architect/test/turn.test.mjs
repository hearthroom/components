import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../../components/game-core/dist/index.mjs';
import { fixture } from '../qa/sdk.mjs';
import { architect } from '../src/game.mjs';
import { actions, orient, compile, solve } from '../src/room.mjs';
import { readFileSync } from 'node:fs';
const make = (sdk) => createGame(architect, sdk, { seed: 'demo' });
function play(g) {
  for (const d of solve(compile(g.state.blocks))) {
    const action = actions.find((a) => -orient(g.state.basis, a)[1] === d);
    assert.ok(g.dispatch('tilt', { action, dt: 1100 }).ok);
  }
  assert.equal(g.state.phase, 'door');
  if (g.state.index < 3) assert.ok(g.dispatch('pledge', { text: '翻到底' }).ok);
}
async function cross(g) {
  play(g);
  const quote = await g.turn.plan([
    { step: g.state.index === 3 ? 'report' : 'design', input: { locale: 'zh-Hant' } },
  ]);
  assert.equal(quote.expectedCharge, 20);
  return g.turn.run(quote, { maxCharge: quote.maxCharge });
}
test('card tools match the game commands and pinned, non-adult tags', () => {
  const card = JSON.parse(readFileSync(new URL('../card.json', import.meta.url)));
  const { tags } = JSON.parse(readFileSync(new URL('../../../contracts/game-tags.json', import.meta.url)));
  assert.equal(card.game.tags[1], 4191);
  for (const id of card.game.tags) assert.ok(tags.some((t) => t.id === id && !t.adult));
  for (const tool of card.tools) assert.deepEqual(tool.schema, architect.commands[tool.name].schema);
});
test('four confirmed quotes, durable restart, three layouts then one inspection', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { sdk, calls } = fixture();
  const g = make(sdk);
  for (let i = 0; i < 4; i++) {
    ctx.mock.timers.tick(61000); // Model normal time between rooms without waiting for the SDK write window.
    const receipt = await cross(g);
    assert.equal(receipt.rows.at(-1).status, 'applied');
    assert.equal(receipt.charged, 20);
  }
  assert.equal(g.state.phase, 'report');
  assert.deepEqual(
    calls.filter((x) => x[0] !== 'estimate'),
    ['judge', 'judge', 'judge', 'inspect'].flatMap((name, i) => [
      ['open', 28],
      [name, i + 1],
    ]),
  );
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  assert.deepEqual(restored.state, g.state);
  assert.equal(await restored.turn.resume(), null);
});
test('invalid room is replaced and rejected tool output repairs once within one cap', async () => {
  for (const mode of ['invalid', 'malformed']) {
    const { sdk, calls } = fixture(null, mode),
      g = make(sdk);
    const result = await cross(g);
    assert.equal(g.state.index, 1);
    assert.equal(result.rows.at(-1).status, mode === 'malformed' ? 'fallback' : 'applied');
    assert.ok(g.state.replaced || g.state.offline);
    assert.equal(calls.filter((x) => x[0] === 'open').length, 1);
    assert.equal(calls.filter((x) => x[0] === 'judge').length, mode === 'malformed' ? 2 : 1);
  }
});
test('ambiguous transport never advances and never reports zero charge', async () => {
  const { sdk } = fixture(null, 'unknown'),
    g = make(sdk);
  const r = await cross(g);
  assert.equal(r.rows.at(-1).status, 'unknown');
  assert.equal(r.charged, null);
  assert.equal(g.state.phase, 'door');
});
test('insufficient credits cannot silently open another batch after reload', async () => {
  const { sdk, calls } = fixture();
  const open = sdk.batch.open;
  sdk.batch.open = async () => {
    throw Object.assign(Error('denied'), { code: 'INSUFFICIENT' });
  };
  const game = make(sdk);
  play(game);
  const quote = await game.turn.plan([{ step: 'design', input: { locale: 'zh-Hant' } }]);
  const result = await runDoor(game, sdk, quote);
  assert.equal(result.refused, true);
  assert.equal(sdk.save.get('hg-pending'), undefined);
  sdk.batch.open = open;
  const restored = make(sdk);
  assert.ok(await restored.save.restore());
  assert.equal(await resumeDoor(restored, sdk), null);
  assert.equal(restored.state.phase, 'door');
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
test('an interruption before refusal cleanup also returns to confirmation', async () => {
  const { sdk, calls } = fixture();
  const open = sdk.batch.open;
  sdk.batch.open = async () => {
    throw Object.assign(Error('denied'), { code: 'INSUFFICIENT' });
  };
  const g = make(sdk);
  await assert.rejects(cross(g));
  sdk.batch.open = open;
  const restored = make(sdk);
  await restored.save.restore();
  await resumeDoor(restored, sdk);
  assert.equal(restored.state.phase, 'door');
  assert.equal(calls.filter((c) => c[0] === 'open').length, 0);
});
import { runDoor, resumeDoor } from '../src/paid.mjs';
test('an already opened unresolved batch is never cleared as a refusal', async () => {
  const { sdk, calls } = fixture(null, 'unknown');
  await cross(make(sdk));
  const pending = sdk.save.get('hg-pending');
  assert.ok(pending.batch);
  const restored = make(sdk);
  await restored.save.restore();
  const result = await resumeDoor(restored, sdk);
  assert.equal(result.rows.at(-1).status, 'unknown');
  assert.equal(sdk.save.get('hg-pending').batch, pending.batch);
  assert.equal(calls.filter((c) => c[0] === 'open').length, 1);
});
