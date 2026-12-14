import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(readFileSync(file, 'utf8'));

test('Harbor builds keep author order and append 3D to Three and 2D to Phaser cards', t => {
  const seed = read(join(root, 'cards/harbor/card.json'));
  const catalog = read(join(root, 'contracts/game-tags.json'));
  const three = catalog.tags.find(tag => tag.id === 4191);
  assert.equal(three.names.en, '3D');
  assert.equal(three.adult, false);
  const dir = mkdtempSync(join(tmpdir(), 'harbor-tags-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const engine of ['three', 'phaser']) {
    for (const hosting of ['library', 'github']) {
      const out = join(dir, engine + '-' + hosting);
      execFileSync(process.execPath, ['scripts/build-demo-card.mjs', '--engine', engine,
        '--hosting', hosting, '--repo', 'example/harbor', '--out', out], { cwd: root });
      const card = read(join(out, 'card.json'));
      assert.deepEqual(card.tags, seed.tags);
      assert.deepEqual(card.game.tags.slice(0, seed.game.tags.length), seed.game.tags);
      if (engine === 'three') assert.deepEqual(card.game.tags, [...seed.game.tags, three.id]);
      else assert.deepEqual(card.game.tags, [...seed.game.tags, 3871]); // 2D
    }
  }
});
