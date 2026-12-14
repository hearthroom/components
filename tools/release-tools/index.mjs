// Node build tool: immutable versioned releases, exact-pin vendoring with a
// lock file, drift checks, and display-rule ownership merges.
// Callers supply every registry, pin and input/output path.
// Paths must be canonical (no symlinks anywhere in the path; on macOS resolve
// /tmp and /var to their real paths first).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const LOCK_FILE = 'vendor.lock.json';
const MANIFEST_FILE = 'release.json';

const need = (ok, msg) => { if (!ok) throw Error('release:' + msg); };
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const bytes = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const sort = (xs) => xs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const nameOK = (x) => typeof x === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(x);
// Exact X.Y.Z[-lowercase.prerelease]; no ranges, tags or build metadata.
const versionOK = (x) => typeof x === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:\.[a-z0-9]+)*)?$/.test(x);
const hashOK = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function noSymlinks(file) {
  const full = path.resolve(file);
  let at = path.parse(full).root;
  for (const part of full.slice(at.length).split(path.sep).filter(Boolean)) {
    at = path.join(at, part);
    try { need(!fs.lstatSync(at).isSymbolicLink(), 'symlink:' + at); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return full;
}

// Relative POSIX paths only; refuses traversal, env files, VCS, credential
// folders, local account state and dependency trees.
function relOK(rel) {
  need(typeof rel === 'string' && rel.length && !path.isAbsolute(rel) && !rel.includes('\\') &&
    rel.split('/').every((x) => x && x !== '.' && x !== '..') &&
    !rel.split('/').some((x) => x.startsWith('.env') || ['.git', '.aws', '.hearthroom', 'node_modules'].includes(x)), 'path:' + rel);
  return rel;
}
const safeFile = (root, rel) => noSymlinks(path.join(root, relOK(rel)));
function disjoint(a, b) { need(a !== b && !a.startsWith(b + path.sep) && !b.startsWith(a + path.sep), 'overlap'); }
function outPath(dir) { const out = noSymlinks(dir); need(!fs.existsSync(out), 'output-exists'); return out; }

function walk(root, base = '') {
  return sort(fs.readdirSync(path.join(root, base))).flatMap((name) => {
    const rel = base ? base + '/' + name : name, stat = fs.lstatSync(path.join(root, rel));
    need(!stat.isSymbolicLink(), 'symlink:' + rel);
    need(stat.isFile() || stat.isDirectory(), 'file-type:' + rel);
    return stat.isDirectory() ? walk(root, rel) : [rel];
  });
}

// Writes into a staging directory beside `out`, then renames it into place.
function writeNew(out, rows) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const staging = fs.mkdtempSync(path.join(path.dirname(out), '.release-stage-'));
  try {
    for (const { file, data } of rows) {
      const target = safeFile(staging, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data, { flag: 'wx' });
    }
    need(!fs.existsSync(out), 'output-exists');
    fs.renameSync(staging, out);
  } finally { if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true }); }
}

function metadata({ name, version, dependencies = {}, provides = [] }) {
  need(nameOK(name), 'name');
  need(versionOK(version), 'version');
  need(object(dependencies), 'dependencies');
  const deps = {};
  for (const key of sort(Object.keys(dependencies))) {
    need(nameOK(key) && versionOK(dependencies[key]), 'dependency:' + key);
    deps[key] = dependencies[key];
  }
  need(Array.isArray(provides) && provides.every(nameOK) && new Set(provides).size === provides.length, 'providers');
  return { name, version, dependencies: deps, provides: sort([...provides]) };
}

/** Copies the listed files into a new outDir with a release.json manifest. Never overwrites. */
export function buildRelease({ sourceDir, files, outDir, ...spec }) {
  const out = outPath(outDir), source = noSymlinks(sourceDir);
  disjoint(source, out);
  const meta = metadata(spec);
  need(Array.isArray(files) && files.length && new Set(files).size === files.length, 'files');
  const rows = sort([...files]).map((file) => {
    relOK(file);
    need(file !== MANIFEST_FILE, 'reserved');
    const from = safeFile(source, file);
    need(fs.lstatSync(from).isFile(), 'file:' + file);
    return { file, data: fs.readFileSync(from) };
  });
  const manifest = { schema: 1, ...meta, files: rows.map(({ file, data }) => ({ path: file, bytes: data.length, sha256: sha256(data) })) };
  writeNew(out, [...rows, { file: MANIFEST_FILE, data: bytes(manifest) }]);
  return manifest;
}

/** Checks the exact file set, sizes and hashes of a release directory. */
export function verifyRelease(dir) {
  const root = noSymlinks(dir), raw = fs.readFileSync(safeFile(root, MANIFEST_FILE)), m = JSON.parse(raw);
  need(m.schema === 1, 'schema');
  metadata(m);
  need(Array.isArray(m.files) && m.files.length, 'files');
  const names = m.files.map((x) => relOK(x.path));
  need(new Set(names).size === names.length && !names.includes(MANIFEST_FILE), 'file-set');
  need(JSON.stringify(sort([...names, MANIFEST_FILE])) === JSON.stringify(walk(root)), 'file-set');
  const contents = [{ file: MANIFEST_FILE, data: raw }];
  for (const row of m.files) {
    need(Number.isSafeInteger(row.bytes) && row.bytes >= 0 && hashOK(row.sha256), 'file-metadata');
    const data = fs.readFileSync(safeFile(root, row.path));
    need(data.length === row.bytes && sha256(data) === row.sha256, 'hash:' + row.path);
    contents.push({ file: row.path, data });
  }
  return { manifest: m, manifestSha256: sha256(raw), contents };
}

/** Rejects missing, modified or extra files in a vendored tree. Returns the lock. */
export function checkDrift(dir) {
  const root = noSymlinks(dir), lock = JSON.parse(fs.readFileSync(safeFile(root, LOCK_FILE)));
  need(lock.schema === 1 && Array.isArray(lock.packages) && lock.packages.length, 'drift:lock');
  const expected = [LOCK_FILE], names = new Set();
  for (const pin of lock.packages) {
    need(nameOK(pin.name) && versionOK(pin.version) && hashOK(pin.manifestSha256) && !names.has(pin.name), 'drift:pin');
    names.add(pin.name);
    const folder = 'packages/' + pin.name;
    let result;
    try { result = verifyRelease(safeFile(root, folder)); } catch (e) { throw Error('release:drift:' + e.message); }
    need(result.manifestSha256 === pin.manifestSha256 && result.manifest.name === pin.name && result.manifest.version === pin.version, 'drift:manifest');
    expected.push(folder + '/' + MANIFEST_FILE, ...result.manifest.files.map((x) => folder + '/' + x.path));
  }
  need(JSON.stringify(sort(expected)) === JSON.stringify(walk(root)), 'drift:file-set');
  return lock;
}

/**
 * Copies exact pins `[{name, version, manifestSha256}]` from registryDir
 * (`<name>/<version>/release.json`) into a new outDir in dependency order.
 * Pass previousDir on upgrade; it must be drift-free and is never modified.
 */
export function vendor({ registryDir, pins, outDir, previousDir }) {
  const out = outPath(outDir), registry = noSymlinks(registryDir);
  disjoint(registry, out);
  if (previousDir) { disjoint(noSymlinks(previousDir), out); checkDrift(previousDir); }
  need(Array.isArray(pins) && pins.length, 'pins');
  const modules = new Map(), owners = new Map();
  for (const pin of pins) {
    need(nameOK(pin.name) && versionOK(pin.version) && hashOK(pin.manifestSha256), 'pin');
    need(!modules.has(pin.name), 'duplicate-pin');
    const dir = safeFile(registry, pin.name + '/' + pin.version), verified = verifyRelease(dir), m = verified.manifest;
    need(verified.manifestSha256 === pin.manifestSha256 && m.name === pin.name && m.version === pin.version, 'pin:' + pin.name);
    for (const cap of m.provides) { need(!owners.has(cap), 'provider:' + cap); owners.set(cap, pin.name); }
    modules.set(pin.name, { dir, pin, manifest: m, contents: verified.contents });
  }
  const order = [], visiting = new Set(), visited = new Set();
  function visit(name) {
    need(!visiting.has(name), 'dependency-cycle:' + name);
    if (visited.has(name)) return;
    visiting.add(name);
    const mod = modules.get(name);
    for (const dep of sort(Object.keys(mod.manifest.dependencies))) {
      need(modules.get(dep)?.pin.version === mod.manifest.dependencies[dep], 'dependency:' + dep);
      visit(dep);
    }
    visiting.delete(name);
    visited.add(name);
    order.push(mod);
  }
  for (const name of sort([...modules.keys()])) visit(name);
  const rows = [];
  for (const { pin, contents } of order) {
    for (const { file, data } of contents) rows.push({ file: 'packages/' + pin.name + '/' + file, data });
  }
  const lock = { schema: 1, packages: order.map(({ pin }) => ({ name: pin.name, version: pin.version, manifestSha256: pin.manifestSha256 })) };
  rows.push({ file: LOCK_FILE, data: bytes(lock) });
  writeNew(out, rows);
  return lock;
}

/**
 * Merges display rules in memory. Every previous rule needs a decision
 * (retain with its JSON SHA-256, replace, or drop) and a reason. Replacements
 * keep the original position; new rules are appended.
 */
export function assembleRules({ previous, replacements, decisions, replacementBudget = 120 * 1024, totalBudget = 32 * 1024 * 1024 }) {
  need(object(previous) && Array.isArray(previous.rules) && Array.isArray(replacements) && Array.isArray(decisions), 'rules');
  need(Number.isSafeInteger(replacementBudget) && replacementBudget > 0 && replacementBudget <= 128 * 1024 &&
    Number.isSafeInteger(totalBudget) && totalBudget > 0 && totalBudget <= 32 * 1024 * 1024, 'budget');
  const oldIds = new Set(previous.rules.map((x) => x.id)), byDecision = new Map();
  need(oldIds.size === previous.rules.length, 'duplicate-old');
  for (const d of decisions) {
    need(oldIds.has(d.id) && !byDecision.has(d.id) && ['retain', 'replace', 'drop'].includes(d.action) && typeof d.reason === 'string' && d.reason.trim(), 'ownership');
    byDecision.set(d.id, d);
  }
  need(byDecision.size === oldIds.size, 'ownership');
  const replacementMap = new Map();
  for (const rule of replacements) { need(!replacementMap.has(rule.id), 'duplicate-rule'); replacementMap.set(rule.id, rule); }
  const ordered = [];
  for (const old of previous.rules) {
    const d = byDecision.get(old.id);
    if (d.action === 'retain') {
      need(!replacementMap.has(old.id), 'ownership:retained-replacement:' + old.id);
      need(hashOK(d.sha256) && sha256(JSON.stringify(old)) === d.sha256, 'retain:' + old.id);
      ordered.push(old);
    }
    if (d.action === 'replace') { need(replacementMap.has(old.id), 'replacement:' + old.id); ordered.push(replacementMap.get(old.id)); }
    if (d.action === 'drop') need(!replacementMap.has(old.id), 'ownership:dropped-replacement:' + old.id);
  }
  const rules = [...ordered, ...replacements.filter((rule) => !oldIds.has(rule.id))], ids = new Set();
  for (const rule of rules) {
    need(typeof rule.id === 'string' && rule.id.length && !ids.has(rule.id), 'duplicate-rule');
    ids.add(rule.id);
    need(typeof rule.find === 'string' && rule.find.length && typeof rule.replace === 'string' && typeof rule.enabled === 'boolean', 'rule-shape');
    need(Buffer.byteLength(rule.replace) <= replacementBudget, 'rule-size:' + rule.id);
  }
  const result = { ...previous, rules };
  need(bytes(result).length <= totalBudget, 'total-size');
  return result;
}
