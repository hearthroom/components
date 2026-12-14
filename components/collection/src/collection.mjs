// Bounded ID collection over an injected synchronous storage.
// The caller is the trusted producer of performed events and owns storage
// scheduling, quotas and cross-device durability.

const need = (ok, msg) => { if (!ok) throw Error('collection:' + msg); };
const idOK = (x) => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const byteLength = (text) => new TextEncoder().encode(text).length;

/**
 * @param {{catalog: {id: string, actor: string}[], storage: {get(key: string): unknown, set(key: string, value: unknown): unknown, flush?(): unknown}, key: string, maxIds?: number, maxBytes?: number}} options
 */
export function createCollection({ catalog, storage, key, maxIds = 256, maxBytes = 12 * 1024 }) {
  need(Number.isSafeInteger(maxIds) && maxIds > 0 && maxIds <= 1024 && Number.isSafeInteger(maxBytes) && maxBytes >= 30 && maxBytes <= 65536, 'limits');
  need(idOK(key) && storage && typeof storage.get === 'function' && typeof storage.set === 'function', 'storage');
  need(Array.isArray(catalog) && catalog.length > 0 && catalog.length <= maxIds, 'catalog');
  const legal = new Map();
  for (const row of catalog) {
    need(object(row) && idOK(row.id) && idOK(row.actor) && !legal.has(row.id), 'catalog');
    legal.set(row.id, row.actor);
  }
  let live = true, context = null;

  // The host supplies the current conversation and its lifecycle generation.
  function observe(value) {
    if (!live) return;
    context = value && typeof value.conversationId === 'string' && value.conversationId.length > 0 && value.conversationId.length <= 128 &&
      Number.isSafeInteger(value.generation) && value.generation >= 0
      ? { conversationId: value.conversationId, generation: value.generation }
      : null;
  }

  function decode() {
    let value;
    try { value = storage.get(key); } catch (error) { return { status: 'unavailable', error }; }
    if (value == null) value = { schemaVersion: 1, ids: [] };
    let json;
    try {
      json = JSON.stringify(value);
      if (typeof json !== 'string') return { status: 'invalid' };
      value = JSON.parse(json);
    } catch { return { status: 'invalid' }; }
    if (!object(value)) return { status: 'invalid' };
    if (Number.isSafeInteger(value.schemaVersion) && value.schemaVersion > 1) return { status: 'future' };
    if (value.schemaVersion !== 1 || !Array.isArray(value.ids) || value.ids.length > maxIds || new Set(value.ids).size !== value.ids.length ||
      !value.ids.every((id) => idOK(id) && legal.has(id))) return { status: 'invalid' };
    if (byteLength(json) > maxBytes) return { status: 'oversize' };
    return { status: 'ok', value };
  }

  function read() {
    const result = decode();
    return Object.freeze({ status: result.status, ids: Object.freeze(result.status === 'ok' ? [...result.value.ids].sort() : []), durability: 'UNKNOWN' });
  }

  // Records only a completed, presented event from the catalogued actor in the
  // current context. Every record re-reads storage and keeps unknown keys.
  function record(event) {
    if (!live || !context || !object(event) || event.conversationId !== context.conversationId || event.generation !== context.generation ||
      event.completed !== true || event.presented !== true || !legal.has(event.id) || legal.get(event.id) !== event.actor) return { status: 'rejected' };
    const decoded = decode();
    if (decoded.status !== 'ok') return { status: 'blocked', reason: decoded.status };
    if (decoded.value.ids.includes(event.id)) return { status: 'duplicate' };
    const next = { ...decoded.value, ids: [...decoded.value.ids, event.id].sort() };
    if (next.ids.length > maxIds || byteLength(JSON.stringify(next)) > maxBytes) return { status: 'blocked', reason: 'limits' };
    try {
      const result = storage.set(key, next);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).catch(() => {});
        return { status: 'unknown', durability: 'UNKNOWN', reason: 'async-storage-not-supported' };
      }
      if (typeof storage.flush === 'function') {
        const flush = storage.flush();
        if (flush && typeof flush.then === 'function') {
          Promise.resolve(flush).catch(() => {});
          return { status: 'unknown', durability: 'UNKNOWN', reason: 'async-storage-not-supported' };
        }
      }
    } catch (error) { return { status: 'unknown', durability: 'UNKNOWN', error }; }
    return { status: 'requested', durability: 'UNKNOWN' };
  }

  function dispose() { live = false; context = null; }

  return Object.freeze({ observe, read, record, dispose });
}
