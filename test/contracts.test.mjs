import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv from 'ajv';

const names = ['shared', 'hearthroom-source', 'hearthroom-index', 'component', 'hearthroom.lock', 'assets-manifest', 'card', 'recipes'];
const schemas = new Ajv({ allErrors: true });
const validators = Object.fromEntries(names.map((name) => {
  const schema = JSON.parse(readFileSync(new URL(`../contracts/schemas/${name}.schema.json`, import.meta.url)));
  schemas.addSchema(schema);
  return [name, schema.$id];
}));

function checks(name, good, bad) {
  const validate = schemas.getSchema(validators[name]);
  for (const sample of good) {
    assert.equal(validate(sample), true, JSON.stringify(validate.errors));
  }
  for (const sample of bad) {
    assert.equal(validate(sample), false, JSON.stringify(sample));
  }
}

const hash = 'a'.repeat(64);
const commit = 'b'.repeat(40);
const labels = { 'zh-Hant': '範本', en: 'Example' };
const file = { path: 'dist/index.mjs', bytes: 500, sha256: hash };
const github = { repo: 'example/assets', ref: 'main', root: 'assets' };
const source = {
  protocol: 1, name: 'official', title: labels, owner: 'hearthroom',
  contact: 'https://github.com/hearthroom/components/issues', license: 'MIT',
  components: ['components/game-core'],
};
const component = {
  id: 'official/game-core', version: '1.0.0-rc.1', kind: 'core', engine: 'none',
  authors: ['hearthroom'], title: labels, summary: labels, rating: 'PG15',
  cover: 'media/cover.webp', requires: { protocol: 3, capabilities: ['saves'], components: {} },
  entry: file.path, files: [file], provides: { commands: ['move'], events: ['scene:ready'], contexts: [], tools: [], variables: null },
  saveVersion: 1, agentGuide: 'AGENTS.md',
};
const locked = {
  id: component.id, version: component.version, source: 'github:hearthroom/components',
  commit, manifestSha256: hash, dir: 'assets/components/official/game-core@1.0.0-rc.1',
  files: [{ path: file.path, sha256: hash }],
};
const asset = { path: '港口/map 100%.webp', bytes: 500, sha256: hash, group: 'start', kind: 'image', aiGenerated: false };

test('source v1 bounds the component list and rejects ambiguous paths', () => {
  checks('hearthroom-source', [source, { ...source, components: [] }], [
    { ...source, protocol: 2 }, { ...source, name: 'Official' },
    { ...source, components: ['components/../path'] }, { ...source, components: ['components//foo'] },
    { ...source, components: ['./foo'] }, { ...source, components: ['foo\\bar'] },
    { ...source, components: ['trailing-newline\n'] },
    { ...source, components: Array.from({ length: 201 }, (_, n) => `components/${n}`) },
  ]);
});

test('component capabilities use the negotiated sandbox protocol and current ratings', () => {
  checks('component', [component, { ...component, kind: 'asset-pack', entry: undefined }, { ...component, kind: 'library' },
    { ...component, rating: 'R' }, { ...component, requires: { ...component.requires, capabilities: ['rooms'] } }], [
    { ...component, kind: 'library', entry: undefined }, { ...component, kind: 'widget' },
    { ...component, version: '01.0.0' }, { ...component, version: '1.0.0-01' },
    { ...component, summary: { en: 'Only English' } }, { ...component, rating: '18+' },
    { ...component, requires: { ...component.requires, capabilities: ['network'] } },
    { ...component, screenshots: Array.from({ length: 5 }, (_, n) => `media/${n}.webp`) },
    { ...component, files: [{ ...file, sha256: '1234' }] },
  ]);
});

test('lock pins sources and hashes, and card declarations omit play instructions', () => {
  const lock = { lock: 1, components: [locked], hosting: { assets: 'library', github: null } };
  const pinned = { assets: 'github', github: { ...github, commit } };
  checks('hearthroom.lock', [lock, { ...lock, hosting: { assets: 'github', github } }, { ...lock, hosting: pinned }], [
    { ...lock, hosting: { ...pinned, github: { ...github, commit: 'main' } } },
    { ...lock, components: [{ ...locked, commit: 'main' }] },
    { ...lock, components: [{ ...locked, source: 'https://example.com/repo' }] },
    { ...lock, hosting: { assets: 'github', github: null } },
  ]);
  checks('card', [{ formatVersion: 1, name: 'Existing' }, {
    game: { engine: 'dom', tags: [19] }, hosting: { assets: 'github', github },
  }, {
    game: { engine: 'godot', tags: [19] }, hosting: { assets: 'library' },
  }], [
    { game: { engine: 'unity', tags: [19] } },
    { game: { engine: 'none', howToPlay: 'Review instructions', tags: [19] } },
    { hosting: { assets: 'library', github } }, { hosting: { assets: 'github' } },
  ]);
});

test('manifest distinguishes local files, library URLs, and relative signed relay URLs', () => {
  const manifest = (entry) => ({ version: 1, assets: { port: entry } });
  const relay = `/gh/example/assets/${commit}/assets/map.webp?h=${hash}&n=500&s=${'s'.repeat(43)}`;
  checks('assets-manifest', [manifest(asset), manifest({ ...asset, url: 'https://assets.example.test/port.webp' }),
    manifest({ ...asset, path: 'godot/game.pck', kind: 'pck', url: relay.replace('map.webp', 'game.pck') }),
    manifest({ ...asset, url: relay })], [
    manifest({ ...asset, aiGenerated: 'false' }), manifest({ ...asset, bytes: 104857601 }),
    manifest({ ...asset, url: '//other.example.test/port.webp' }),
    manifest({ ...asset, url: relay.replace(commit, 'main') }),
    manifest({ ...asset, url: relay.replace('&n=500', '&n=0500') }),
  ]);
});

test('the shared relay signature vector covers canonical UTF-8, spaces and percent', () => {
  const vector = JSON.parse(readFileSync(new URL('../contracts/relay-signature-vector.json', import.meta.url)));
  const encoded = vector.path.split('/').map((part) => encodeURIComponent(part)).join('/');
  const directory = [vector.owner, vector.repo, vector.commit, encoded].join('/');
  const canonical = directory + '?h=' + vector.sha256 + '&n=' + String(vector.bytes);
  assert.equal(canonical, vector.canonical);
  assert.equal(createHmac('sha256', vector.key).update(canonical, 'utf8').digest('base64url'), vector.signature);
  const url = '/gh/' + canonical + '&s=' + vector.signature;
  checks('assets-manifest', [{ version: 1, assets: { fixture: {
    path: vector.path, bytes: vector.bytes, sha256: vector.sha256, group: 'start', kind: 'image', aiGenerated: false, url,
  } } }], []);
});

test('the official source manifest and relay status table are readable by consumers', () => {
  checks('hearthroom-source', [JSON.parse(readFileSync(new URL('../hearthroom-source.json', import.meta.url)))], []);
  const statuses = JSON.parse(readFileSync(new URL('../contracts/relay-errors.json', import.meta.url)));
  assert.deepEqual(statuses, {
    bad_request: 400, not_registered: 403, blocked: 451, type_not_allowed: 415, hash_mismatch: 409,
    source_missing: 404, source_rate_limited: 503, too_large: 413, source_unavailable: 502,
  });
});

test('promo images are optional ordered local PNG, JPEG or WebP paths', () => {
  const withImages = (promoImages) => ({
    game: { engine: 'three', tags: [599], promoImages },
    hosting: { assets: 'github', github },
  });
  checks('card', [
    withImages(undefined),
    withImages(['promo/開場.WEBP', 'promo/2.jpeg', 'promo/3.JPG', '港口.png']),
    withImages(Array.from({ length: 8 }, (_, n) => 'promo/' + n + '.jpg')),
  ], [[], null, ['https://assets.example.test/cover.webp'], ['/gh/cover.webp'], ['C:/promo/cover.png'], ['promo/../cover.webp'],
    ['promo/video.mp4'], ['promo/cover.svg'], ['promo/cover.png?x=y'],
    Array.from({ length: 9 }, (_, n) => 'promo/' + n + '.jpg')].map(withImages));
});

test('game cards require 1–20 distinct Steam tag IDs in author order', () => {
  const ids = [492, 19, 21, 597, 4182, 599, 9, 122, 3871, 4191, 493, 113, 4166, 4305, 1742, 3834, 3859, 1684, 4726, 3964, 3993];
  const withTags = (tags) => ({ game: { engine: 'none', tags } });
  const ordered = withTags([19, 492]);
  checks('card', [{ tags: ['existing-topic'] }, ordered, withTags(ids.slice(0, 1)), withTags(ids.slice(0, 20))], [
    withTags(undefined), withTags(null), withTags([]), withTags(['492']), withTags([492, 492]),
    withTags([0]), withTags([1.5]), withTags([4294967296]), withTags(ids),
  ]);
  assert.deepEqual(ordered.game.tags, [19, 492]);
});

test('the game tag snapshot has unique IDs and all five locale names', () => {
  const catalog = JSON.parse(readFileSync(new URL('../contracts/game-tags.json', import.meta.url)));
  assert.equal(new Date(catalog.retrievedAt).toISOString().slice(0, 10), catalog.retrievedAt);
  assert.equal(catalog.defaultPopularLimit, 40);
  assert.ok(catalog.tags.length > catalog.defaultPopularLimit);
  const ids = new Set(catalog.tags.map(({ id }) => id));
  assert.equal(ids.size, catalog.tags.length);
  for (const { id, names, adult } of catalog.tags) {
    assert.ok(Number.isInteger(id) && id > 0 && id <= 0xffffffff);
    assert.deepEqual(Object.keys(names).sort(), ['en', 'ja', 'ko', 'zh-Hans', 'zh-Hant']);
    assert.ok(Object.values(names).every((label) => typeof label === 'string' && label.trim()));
    assert.equal(typeof adult, 'boolean');
  }
  const adultIds = catalog.tags.filter(({ adult }) => adult).map(({ id }) => id);
  assert.deepEqual(adultIds.sort((a, b) => a - b), [6650, 9130, 12095]);
});

test('only trusted catalog sources may use platform names and gh is never a source', () => {
  checks('hearthroom-source', [
    source, { ...source, name: 'community' }, { ...source, name: 'private-library' },
  ], [{ ...source, name: 'gh' }]);
  const validatePersonal = schemas.getSchema(validators.shared + '#/definitions/personalSourceName');
  assert.ok(validatePersonal('private-library'));
  for (const name of ['official', 'community', 'gh', 'Official', 'community\n']) {
    assert.equal(validatePersonal(name), false);
  }
  checks('component', [{ ...component, id: 'community/core' }], [{ ...component, id: 'gh/core' }]);
});

test('source indexes are bounded text projections with normalized component paths', () => {
  const row = {
    id: 'third-party/demo', version: '1.0.0', kind: 'template', engine: 'three', title: labels,
    summary: labels, rating: 'R', license: 'MIT', dir: 'components/demo',
  };
  const index = (components) => ({ protocol: 1, components });
  checks('hearthroom-index', [index([row]), index([{ ...row, id: 'official/demo' }, { ...row, id: 'community/demo' }]), index([])], [
    { ...index([row]), protocol: 2 },
    index([{ ...row, cover: 'media/banner.webp' }]),
    index([{ ...row, dir: 'components/../demo' }]),
    index([{ ...row, version: 'main' }]),
    index([{ ...row, title: { en: 'Only English' } }]),
    index([{ ...row, id: 'gh/demo' }]),
    index([{ ...row, license: undefined }]),
    index(Array.from({ length: 201 }, (_, n) => ({ ...row, id: 'third-party/demo-' + n }))),
  ]);
});

test('component manifests and source indexes accept optional bounded keywords', () => {
  const row = {
    id: 'official/virtual-input', version: '1.0.0', kind: 'ui', engine: 'none', title: labels,
    summary: labels, rating: 'G', license: 'MIT', dir: 'components/virtual-input',
  };
  const validKeywords = ['搖桿', '手機搖桿', 'joystick', 'touch controls'];
  checks('component', [
    component,
    { ...component, keywords: validKeywords },
    { ...component, keywords: [] },
    { ...component, keywords: Array.from({ length: 20 }, (_, n) => `kw-${n}`) },
  ], [
    { ...component, keywords: [''] },
    { ...component, keywords: ['a'.repeat(41)] },
    { ...component, keywords: ['line1\nline2'] },
    { ...component, keywords: ['dup', 'dup'] },
    { ...component, keywords: Array.from({ length: 21 }, (_, n) => `kw-${n}`) },
    { ...component, keywords: 'joystick' },
  ]);
  checks('hearthroom-index', [
    { protocol: 1, components: [{ ...row, keywords: validKeywords }] },
  ], [
    { protocol: 1, components: [{ ...row, keywords: [''] }] },
    { protocol: 1, components: [{ ...row, keywords: ['dup', 'dup'] }] },
    { protocol: 1, components: [{ ...row, keywords: Array.from({ length: 21 }, (_, n) => `kw-${n}`) }] },
  ]);
});

test('canonical recipes catalog passes its contract and covers plan §2 recipes', () => {
  const recipes = JSON.parse(readFileSync(new URL('../contracts/recipes.json', import.meta.url)));
  checks('recipes', [recipes], [
    { ...recipes, version: 2 },
    { ...recipes, recipes: [] },
  ]);
  const ids = new Set(recipes.recipes.map((r) => r.id));
  assert.equal(ids.size, recipes.recipes.length, 'recipe IDs are unique');
  for (const required of ['customs-persuasion', 'keyword-dungeon', 'spell-duel', 'doomsday-reigns', 'neon-survivor', 'turtle-soup', 'black-market-auction', 'hex-tactics', 'werewolf-table', 'visual-novel', 'region-map']) {
    assert.ok(ids.has(required), `missing recipe ${required}`);
  }
});
