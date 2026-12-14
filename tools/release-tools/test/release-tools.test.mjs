import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildRelease, verifyRelease, vendor, checkDrift, sha256, assembleRules } from '../index.mjs';

// realpath: the OS temp dir may sit behind a symlink, which the tool rejects.
function sandbox(fn) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'release-tools-'));
  try { return fn(root); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
const VERSION = '0.1.0-rc.1';
function release(root, name = 'sample', extra = {}) {
  const sourceDir = path.join(root, 'src-' + name);
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.writeFileSync(path.join(sourceDir, 'core.js'), 'globalThis.sample = 1;\n');
  const outDir = path.join(root, 'registry', name, VERSION);
  buildRelease({ name, version: VERSION, sourceDir, files: ['core.js'], outDir, ...extra });
  return { name, version: VERSION, manifestSha256: sha256(fs.readFileSync(path.join(outDir, 'release.json'))) };
}

test('two clean builds are byte identical and a release cannot be overwritten', () => sandbox((root) => {
  const pin = release(root), sourceDir = path.join(root, 'src-sample'), outDir = path.join(root, 'second');
  buildRelease({ ...pin, sourceDir, files: ['core.js'], outDir });
  assert.deepEqual(fs.readFileSync(path.join(outDir, 'release.json')), fs.readFileSync(path.join(root, 'registry/sample', VERSION, 'release.json')));
  assert.throws(() => buildRelease({ ...pin, sourceDir, files: ['core.js'], outDir }), /exists/);
  assert.deepEqual(fs.readdirSync(root).filter((x) => x.startsWith('.release-stage-')), []);
}));

test('tampered, missing and extra release files are rejected', () => sandbox((root) => {
  release(root);
  const dir = path.join(root, 'registry/sample', VERSION), file = path.join(dir, 'core.js');
  fs.writeFileSync(file, 'tamper');
  assert.throws(() => verifyRelease(dir), /hash/);
  fs.unlinkSync(file);
  assert.throws(() => verifyRelease(dir), /file-set/);
  fs.writeFileSync(file, 'globalThis.sample = 1;\n');
  fs.writeFileSync(path.join(dir, 'extra.js'), '');
  assert.throws(() => verifyRelease(dir), /file-set/);
}));

test('unsafe paths, local state files and symlinks fail without output', () => sandbox((root) => {
  const sourceDir = path.join(root, 'src');
  fs.mkdirSync(sourceDir);
  fs.symlinkSync(root, path.join(sourceDir, 'link'));
  fs.writeFileSync(path.join(sourceDir, '.env.local'), 'synthetic fixture');
  for (const file of ['../secret', '/abs/x', '.hearthroom/state.json', '.git/config', 'node_modules/x.js', '.env.local', 'a/../x', 'a\\x', 'link/file', 'release.json']) {
    const outDir = path.join(root, 'out');
    assert.throws(() => buildRelease({ name: 'safe', version: '0.1.0', sourceDir, files: [file], outDir }));
    assert.equal(fs.existsSync(outDir), false);
  }
}));

test('overlapping source/output and non-exact versions fail', () => sandbox((root) => {
  const sourceDir = path.join(root, 'src');
  fs.mkdirSync(sourceDir);
  fs.writeFileSync(path.join(sourceDir, 'a.js'), 'x');
  for (const version of ['latest', '^1.0.0', '1.0.0+build', '1.0.0-RC']) {
    assert.throws(() => buildRelease({ name: 'a', version, sourceDir, files: ['a.js'], outDir: path.join(root, 'out') }), /version/);
  }
  assert.throws(() => buildRelease({ name: 'a', version: '0.1.0', sourceDir, files: ['a.js'], outDir: path.join(sourceDir, 'out') }), /overlap/);
}));

test('vendor locks exact bytes, orders dependencies first and refuses a wrong pin', () => sandbox((root) => {
  const base = release(root, 'base'), app = release(root, 'app', { dependencies: { base: base.version } }), registryDir = path.join(root, 'registry');
  const outDir = path.join(root, 'consumer-a');
  vendor({ registryDir, pins: [app, base], outDir });
  const lock = checkDrift(outDir);
  assert.deepEqual(lock.packages.map((x) => x.name), ['base', 'app']);
  assert.ok(fs.existsSync(path.join(outDir, 'vendor.lock.json')));
  assert.throws(() => vendor({ registryDir, pins: [{ ...base, manifestSha256: '0'.repeat(64) }], outDir: path.join(root, 'bad') }), /pin/);
  assert.equal(fs.existsSync(path.join(root, 'bad')), false);
}));

test('two consumers vendor the same frozen package with different graphs', () => sandbox((root) => {
  const core = release(root, 'core'), extension = release(root, 'extension', { dependencies: { core: core.version } }), registryDir = path.join(root, 'registry');
  const one = path.join(root, 'one'), two = path.join(root, 'two');
  vendor({ registryDir, pins: [core], outDir: one });
  vendor({ registryDir, pins: [extension, core], outDir: two });
  assert.equal(checkDrift(one).packages.length, 1);
  assert.equal(checkDrift(two).packages.length, 2);
  assert.deepEqual(fs.readFileSync(path.join(one, 'packages/core/core.js')), fs.readFileSync(path.join(two, 'packages/core/core.js')));
}));

test('local edits or extra files in the previous tree block an upgrade and stay intact', () => sandbox((root) => {
  const pin = release(root), registryDir = path.join(root, 'registry'), previousDir = path.join(root, 'previous');
  vendor({ registryDir, pins: [pin], outDir: previousDir });
  const file = path.join(previousDir, 'packages/sample/core.js');
  fs.writeFileSync(file, 'local edit');
  assert.throws(() => vendor({ registryDir, pins: [pin], previousDir, outDir: path.join(root, 'upgrade') }), /drift/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'local edit');
  assert.equal(fs.existsSync(path.join(root, 'upgrade')), false);
  fs.writeFileSync(file, 'globalThis.sample = 1;\n');
  checkDrift(previousDir);
  fs.writeFileSync(path.join(previousDir, 'stray.txt'), '');
  assert.throws(() => checkDrift(previousDir), /drift:file-set/);
}));

test('a missing dependency or two owners of one capability reject the whole plan', () => sandbox((root) => {
  const app = release(root, 'app', { dependencies: { base: VERSION } }), registryDir = path.join(root, 'registry');
  assert.throws(() => vendor({ registryDir, pins: [app], outDir: path.join(root, 'missing') }), /dependency/);
  const a = release(root, 'a', { provides: ['composer'] }), b = release(root, 'b', { provides: ['composer'] });
  assert.throws(() => vendor({ registryDir, pins: [a, b], outDir: path.join(root, 'dupe') }), /provider/);
  assert.equal(fs.existsSync(path.join(root, 'dupe')), false);
}));

test('dependency cycles and symlinked output ancestors are rejected', () => sandbox((root) => {
  const a = release(root, 'a', { dependencies: { b: VERSION } }), b = release(root, 'b', { dependencies: { a: VERSION } });
  assert.throws(() => vendor({ registryDir: path.join(root, 'registry'), pins: [a, b], outDir: path.join(root, 'cycle') }), /cycle/);
  fs.symlinkSync(root, path.join(root, 'link'));
  assert.throws(() => vendor({ registryDir: path.join(root, 'registry'), pins: [a, b], outDir: path.join(root, 'link/out') }), /symlink/);
}));

const rule = (id, replace = 'x') => ({ id, name: id, find: `[[${id}]]`, replace, enabled: true });
const retain = (r) => ({ id: r.id, action: 'retain', reason: 'keep', sha256: sha256(JSON.stringify(r)) });

test('rule ownership must cover every previous rule; duplicates and missing replacements reject', () => {
  const previous = { rules: [rule('old')] };
  assert.throws(() => assembleRules({ previous, replacements: [], decisions: [] }), /ownership/);
  assert.throws(() => assembleRules({ previous, replacements: [], decisions: [{ id: 'old', action: 'replace', reason: 'upgrade' }] }), /replacement/);
  assert.throws(() => assembleRules({ previous, replacements: [], decisions: [{ id: 'old', action: 'drop', reason: ' ' }] }), /ownership/);
  assert.throws(() => assembleRules({ previous: { rules: [] }, replacements: [rule('x'), rule('x')], decisions: [] }), /duplicate/);
});

test('retained rules must match their hash; UTF-8 replacement budget applies', () => {
  const old = rule('old');
  assert.equal(assembleRules({ previous: { rules: [old] }, replacements: [rule('new')], decisions: [retain(old)] }).rules.length, 2);
  assert.throws(() => assembleRules({ previous: { rules: [old] }, replacements: [], decisions: [{ ...retain(old), sha256: '0'.repeat(64) }] }), /retain/);
  // 44000 three-byte characters exceed the 120 KiB default while staying under 128 Ki code units.
  assert.throws(() => assembleRules({ previous: { rules: [] }, replacements: [rule('big', '\u20ac'.repeat(44000))], decisions: [] }), /rule-size/);
  assert.throws(() => assembleRules({ previous: { rules: [] }, replacements: [rule('big', 'x'.repeat(200))], decisions: [], totalBudget: 100 }), /total-size/);
});

test('a replacement keeps its original position and a dropped ID cannot return', () => {
  const a = rule('a'), b = rule('b'), c = rule('c');
  const result = assembleRules({ previous: { rules: [a, b, c] }, replacements: [rule('new'), rule('b', 'updated')],
    decisions: [retain(a), { id: 'b', action: 'replace', reason: 'upgrade' }, retain(c)] });
  assert.deepEqual(result.rules.map((r) => r.id), ['a', 'b', 'c', 'new']);
  assert.equal(result.rules[1].replace, 'updated');
  assert.throws(() => assembleRules({ previous: { rules: [a] }, replacements: [rule('a', 'revived')], decisions: [{ id: 'a', action: 'drop', reason: 'remove' }] }), /ownership/);
});

test('original-position replacement preserves chained rule behaviour', () => {
  const first = { ...rule('first', 'y'), find: 'x' }, second = { ...rule('second', 'z'), find: 'y' };
  const result = assembleRules({ previous: { rules: [first, second] }, replacements: [first],
    decisions: [{ id: 'first', action: 'replace', reason: 'same behaviour' }, retain(second)] });
  assert.equal(result.rules.reduce((text, r) => text.split(r.find).join(r.replace), 'x'), 'z');
});
