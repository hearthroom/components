// Changelog data and a "what's new" prompt gate. Pure: no DOM, SDK, storage
// writes or automatic popups. The caller renders entries as text, not HTML.

const need = (ok, msg) => { if (!ok) throw Error('changelog:' + msg); };
const byteLength = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

// SemVer 2.0.0 shape. Numeric parts use BigInt, so precision is unlimited.
function parseVersion(value) {
  need(typeof value === 'string' && value.length <= 200, 'version');
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(value);
  need(match, 'version');
  const pre = match[4]?.split('.') || [];
  need(pre.every((x) => !/^\d+$/.test(x) || x === '0' || x[0] !== '0'), 'version');
  return { core: match.slice(1, 4).map(BigInt), pre };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Compares two SemVer strings; build metadata is ignored. Throws on invalid input. */
export function compareVersion(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  for (let i = 0; i < 3; i++) { const d = cmp(x.core[i], y.core[i]); if (d) return d; }
  if (!x.pre.length || !y.pre.length) return x.pre.length ? -1 : y.pre.length ? 1 : 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === undefined) return -1;
    if (y.pre[i] === undefined) return 1;
    const n = /^\d+$/.test(x.pre[i]), m = /^\d+$/.test(y.pre[i]);
    const d = n && m ? cmp(BigInt(x.pre[i]), BigInt(y.pre[i])) : n !== m ? (n ? -1 : 1) : cmp(x.pre[i], y.pre[i]);
    if (d) return d;
  }
  return 0;
}

/** Validates `[{version, date: 'YYYY-MM-DD', items: [text]}]` and returns frozen entries, newest first. */
export function normalizeEntries(input, { maxEntries = 100, maxBytes = 48 * 1024 } = {}) {
  need(Number.isSafeInteger(maxEntries) && maxEntries > 0 && maxEntries <= 1000 && Number.isSafeInteger(maxBytes) && maxBytes > 0 && maxBytes <= 65536, 'limits');
  need(Array.isArray(input) && input.length <= maxEntries, 'entries');
  const entries = input.map((row) => {
    need(row && typeof row === 'object' && !Array.isArray(row), 'entry');
    parseVersion(row.version);
    need(typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date), 'date');
    const date = new Date(row.date + 'T00:00:00Z');
    need(!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === row.date, 'date');
    need(Array.isArray(row.items) && row.items.length > 0 && row.items.length <= 100 &&
      row.items.every((x) => typeof x === 'string' && x.trim() && x.length <= 4000), 'items');
    return Object.freeze({ version: row.version, date: row.date, items: Object.freeze([...row.items]) });
  }).sort((a, b) => -compareVersion(a.version, b.version));
  for (let i = 1; i < entries.length; i++) need(compareVersion(entries[i - 1].version, entries[i].version) !== 0, 'duplicate-version');
  need(byteLength(entries) <= maxBytes, 'bytes');
  return Object.freeze(entries);
}

/**
 * Decides when to offer the changelog panel and when the "seen" version may be written.
 * observe({conversationId, generation, titleVisit, safe, busy, openingOnly}) feeds host state;
 * offer(seenVersion) -> token | null; present(token) after the panel really shows;
 * cancel(token) on close or display failure; ack(token, writeSeen) after explicit confirmation.
 */
export function createNewsGate({ currentVersion }) {
  parseVersion(currentVersion);
  let live = true, current = null, pending = null, serial = 0;
  const presented = new Set();

  function observe(value) {
    if (!live) return;
    const valid = value && typeof value.conversationId === 'string' && value.conversationId.length > 0 && value.conversationId.length <= 128 &&
      Number.isSafeInteger(value.generation) && value.generation >= 0 && Number.isSafeInteger(value.titleVisit) && value.titleVisit >= 0;
    const next = valid ? {
      key: JSON.stringify([value.conversationId, value.generation, value.titleVisit]),
      eligible: value.safe === true && value.busy === false && value.openingOnly === false,
      busy: value.busy !== false,
    } : null;
    if (!next || next.key !== current?.key || next.busy) pending = null;
    current = next;
  }

  // seenVersion: null or undefined for a first run; anything invalid fails closed.
  function offer(seenVersion) {
    if (!live || !current?.eligible || pending || presented.has(current.key)) return null;
    if (seenVersion != null) {
      try { if (compareVersion(currentVersion, seenVersion) <= 0) return null; } catch { return null; }
    }
    const token = Object.freeze({ version: currentVersion, serial: ++serial });
    pending = { token, key: current.key, shown: false };
    return token;
  }

  const valid = (token) => live && pending && pending.token === token && current?.key === pending.key && !current.busy;

  function present(token) {
    if (!valid(token) || !current.eligible) return false;
    pending.shown = true;
    presented.add(pending.key);
    if (presented.size > 128) presented.delete(presented.values().next().value);
    return true;
  }

  function cancel(token) { if (pending?.token === token) pending = null; }

  // A promise from writeSeen is awaited; ack() then returns a promise of the same result.
  function ack(token, writeSeen) {
    if (!valid(token) || !pending.shown || typeof writeSeen !== 'function') return { status: 'ignored' };
    const entry = pending;
    pending = null;
    const done = { status: 'requested', durability: 'UNKNOWN' };
    // A failed write leaves the shown panel acknowledgeable again, unless the visit moved on.
    const failed = (error) => {
      if (live && current?.key === entry.key && !current.busy && !pending) pending = entry;
      return { status: 'error', error };
    };
    try {
      const result = writeSeen(currentVersion);
      if (result && typeof result.then === 'function') return Promise.resolve(result).then(() => done, failed);
    } catch (error) { return failed(error); }
    return done;
  }

  function dispose() { live = false; pending = null; current = null; presented.clear(); }

  return Object.freeze({ observe, offer, present, cancel, ack, dispose });
}
