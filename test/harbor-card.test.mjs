// The harbor game template card ships to the platform as-is, so it must pass the same card
// contract the CLI and Provider enforce, for both engines the build produces.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv from 'ajv';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const ajv = new Ajv({ allErrors: true });
for (const name of ['shared', 'card']) ajv.addSchema(read(`../contracts/schemas/${name}.schema.json`));
const validate = ajv.getSchema(read('../contracts/schemas/card.schema.json').$id);
const catalog = read('../contracts/game-tags.json');

test('the harbor card passes the card contract for both engines', () => {
  const card = read('../cards/harbor/card.json');
  for (const engine of ['phaser', 'three']) {
    const built = { ...card, game: { ...card.game, engine } };
    assert.equal(validate(built), true, `${engine}: ${JSON.stringify(validate.errors)}`);
  }
});

test('the harbor card tags come from the pinned catalog and are not adult', () => {
  const byId = new Map(catalog.tags.map((tag) => [tag.id, tag]));
  const { tags } = read('../cards/harbor/card.json').game;
  for (const id of tags) {
    assert.ok(byId.has(id), `unknown tag ${id}`);
    assert.equal(byId.get(id).adult, false, `adult tag ${id}`);
  }
});
