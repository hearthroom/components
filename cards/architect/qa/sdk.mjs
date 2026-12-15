import { defaults } from '../src/game.mjs';
export function fixture(stage, mode = 'normal', storage = new Map()) {
  const admitted = storage.get('fixture-admitted') || [];
  const calls = [],
    listeners = new Map();
  let open = false;
  const emit = (e) => {
    for (const f of listeners.get(e) || []) f();
  };
  const quote = { expectedCharge: 20, maxCharge: 28, expiresAt: '2099-12-31T12:00:00Z' };
  const sdk = {
    capabilities: () => ({ contexts: mode !== 'missing' }),
    user: { get: () => ({ locale: 'zh-Hant' }) },
    on(e, f) {
      if (!listeners.has(e)) listeners.set(e, new Set());
      listeners.get(e).add(f);
      return () => listeners.get(e).delete(f);
    },
    history: {
      capabilities: () => ({ available: true }),
      async list() {
        return { conversationKey: 'demo', revision: '1', complete: true, cursor: null, items: [] };
      },
    },
    archive: {
      async list() {
        return { items: [{ id: 'local', isCurrent: true }] };
      },
    },
    stage: {
      open() {
        open = true;
        if (stage) stage.hidden = false;
      },
      el: () => stage,
      visible: () => open,
      close() {
        open = false;
        if (stage) stage.hidden = true;
        emit('stage:close');
      },
    },
    save: {
      get: (k) => structuredClone(storage.get(k)),
      keys: () => [...storage.keys()],
      async set(k, v) {
        storage.set(k, structuredClone(v));
      },
      async remove(k) {
        storage.delete(k);
      },
    },
    batch: {
      async open(o) {
        calls.push(['open', o.maxCharge]);
        if (mode === 'paused-open')
          throw Object.assign(Error('Paused'), { code: 'PAUSED', data: { retryAfter: 2 } });
        if (mode === 'insufficient')
          throw Object.assign(Error('Insufficient credits'), { code: 'INSUFFICIENT' });
        return { batchId: 'test', ...quote, maxCharge: o.maxCharge };
      },
      async close() {
        return { charged: 0, settled: true };
      },
    },
    context: {
      async quoteMany(items) {
        calls.push(['estimate']);
        if (mode === 'limited-quote') return items.map(() => ({ ok: false, code: 'RATE_LIMITED' }));
        return items.map(() => ({ ok: mode !== 'denied', quote }));
      },
      async quote() {
        return quote;
      },
      async run(id, vars, opts) {
        if (mode === 'limited-run') {
          calls.push(['rejected', opts.tool]);
          throw Object.assign(Error('Too many requests'), { code: 'RATE_LIMITED', retryAfter: 2 });
        }
        // A lost response still has a corresponding accepted user operation.
        // Keep this fixture's transcript separate from the game's save API.
        if (!admitted.some((entry) => entry.vars.hg.operation === opts.idempotencyKey)) {
          admitted.push({
            role: 'user',
            callId: 'local-' + admitted.length,
            seq: admitted.length + 1,
            vars: structuredClone(vars),
          });
          storage.set('fixture-admitted', admitted);
        }
        const i = vars.record.room - 1;
        calls.push([opts.tool, i + 1]);
        if (mode === 'paused-check' && i === 0) {
          const key = 'fixture-receipt-check';
          const attempt = (storage.get(key) || 0) + 1;
          storage.set(key, attempt);
          if (attempt <= 2) throw Error('offline');
          if (attempt === 3) throw Object.assign(Error('Paused'), { code: 'PAUSED', retryAfter: 1 });
          if (attempt === 4) throw Object.assign(Error('Try later'), { code: 'RATE_LIMITED' });
        }
        if (mode === 'unknown' || (mode === 'recover' && calls.filter((c) => c[0] === opts.tool).length <= 2))
          throw Error('offline');
        const args = defaults(i);
        if (i < 3) Object.assign(args, { obey: 'plans', defy: 'dungeon', chaos: 'waiting' });
        if (i < 3 && mode === 'invalid') args.blocks = 'wall:48';
        if (i < 3 && mode === 'text') args.sign = '<b>測試</b>';
        return {
          status: 'complete',
          text: '',
          settled: true,
          charged: mode === 'malformed' ? 0 : 20,
          toolCall: { valid: mode !== 'malformed', name: opts.tool, args },
        };
      },
      async instances() {
        return admitted.length ? [{ context: 'architect', source: 'card' }] : [];
      },
      async list(_, { afterSeq, limit }) {
        const entries = admitted.filter((entry) => entry.seq > afterSeq).slice(0, limit);
        return { entries: structuredClone(entries), nextAfterSeq: entries.at(-1)?.seq ?? afterSeq };
      },
    },
  };
  return { sdk, emit, calls, storage };
}
