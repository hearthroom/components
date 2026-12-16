// Native tests for cards/harbor/launch.mjs exercising the real launch module against
// real game-core + engine-three harbor template: quote failure, unpriced quote,
// expired quote fallback to direct turn.run(steps), capability_missing handling,
// and valid quote confirm/cancel.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { fixture } from '../components/game-core/conformance/fixture.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LAUNCH_SRC = readFileSync(join(ROOT, 'cards/harbor/launch.mjs'), 'utf8');
const CORE_URL = pathToFileURL(join(ROOT, 'components/game-core/dist/index.mjs')).href;
const TEMPLATE_URL = pathToFileURL(join(ROOT, 'components/engine-three/dist/templates/harbor.mjs')).href;
const BARRIER_URL = 'data:text/javascript,' + encodeURIComponent(`
  export function createBarrier() {
    return {
      restoreOffered: false,
      whenPlayable: async () => {},
      closeButton: () => document.createElement('button'),
      mounted: () => {},
      offerRestore: () => {},
    };
  }
`);
const ENGINE_URL = 'data:text/javascript,' + encodeURIComponent(`
  export const THREE = {};
  export function createThreeAdapter() {
    return {
      mount: async () => {},
      unmount: () => {},
      setMuted: () => {},
    };
  }
`);

function makeDom() {
  class Node {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.listeners = new Map();
      this.style = { cssText: '', display: '' };
      this.disabled = false;
      this.type = '';
      this.offsetTop = 0;
      this.offsetHeight = 44;
      this._text = '';
    }
    get textContent() {
      if (this.children.length) return this.children.map((c) => c.textContent).join('\n');
      return this._text;
    }
    set textContent(v) {
      this._text = v == null ? '' : String(v);
      this.children = [];
    }
    append(...nodes) {
      for (const n of nodes) this.children.push(n);
    }
    prepend(...nodes) {
      this.children.unshift(...nodes);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    click() {
      if (this.disabled) return;
      for (const fn of this.listeners.get('click') || []) fn();
    }
  }
  const doc = new EventTarget();
  doc.hidden = false;
  doc.createElement = (tag) => new Node(tag);
  const stageEl = new Node('div');
  const findButtons = (root = stageEl) => {
    const out = [];
    const walk = (n) => {
      if (n.tagName === 'BUTTON') out.push(n);
      for (const c of n.children || []) walk(c);
    };
    walk(root);
    return out;
  };
  return { doc, stageEl, findButtons };
}

async function flush(times = 20) {
  for (let i = 0; i < times; i++) await new Promise((r) => setImmediate(r));
}

async function mountHarbor(t, { quoteManyImpl, quoteImpl, runImpl } = {}) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, stageEl, findButtons } = makeDom();
  const f = fixture();
  let contextsCap = true;

  const defaultQuote = () => ({ expectedCharge: 12, maxCharge: 50, expiresAt: new Date(Date.now() + 60_000).toISOString() });
  f.sdk.capabilities = () => ({ contexts: contextsCap });
  f.sdk.user = { get: () => ({ locale: 'zh-Hant' }) };
  f.sdk.stage = { open: () => {}, el: () => stageEl };
  f.sdk.context.instances = async () => [{ context: 'harbormaster', instance: '', source: 'card' }];
  f.sdk.context.quoteMany = async (items) => {
    f.calls.push(['plan', items]);
    if (quoteManyImpl) return quoteManyImpl(items);
    return items.map(() => ({ ok: true, quote: defaultQuote() }));
  };
  f.sdk.context.quote = async (id, vars, opts) => {
    f.calls.push(['quote', id, vars, opts]);
    if (quoteImpl) return quoteImpl(id, vars, opts);
    return defaultQuote();
  };
  f.sdk.context.run = async (id, vars, opts) => {
    f.calls.push(['run', id, vars, opts]);
    if (runImpl) return runImpl(id, vars, opts);
    const callId = f.admit(vars);
    return {
      callId,
      status: 'complete',
      text: 'ok',
      charged: 14,
      settled: true,
      toolCall: { name: 'weather', args: { kind: 'fog', line: '港邊起霧。' }, valid: true },
    };
  };

  globalThis.document = doc;
  globalThis.window = { sdk: f.sdk };

  const dir = mkdtempSync(join(tmpdir(), 'harbor-launch-test-'));
  t.after(() => {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    rmSync(dir, { recursive: true, force: true });
  });

  const manifest = {
    version: 1,
    assets: {
      core: { url: CORE_URL },
      template: { url: TEMPLATE_URL },
      barrier: { url: BARRIER_URL },
      'engine/three': { url: ENGINE_URL },
    },
  };
  const patched = LAUNCH_SRC
    .replace(/\/\*hr:manifest\*\/[\s\S]*?\/\*\/hr:manifest\*\//, JSON.stringify(manifest))
    .replace(/\/\*hr:engine\*\/[\s\S]*?\/\*\/hr:engine\*\//, JSON.stringify('three'));
  const entry = join(dir, 'launch.mjs');
  writeFileSync(entry, patched);

  await import(pathToFileURL(entry).href);
  await flush();

  const root = stageEl.children[0];
  const note = root.children[2];
  const buttonByText = (label) => findButtons(stageEl).find((b) => b.textContent === label);
  return {
    f,
    note,
    buttonByText,
    setContextsCap: (v) => { contextsCap = v; },
    callsOf: (kind) => f.calls.filter(([k]) => k === kind),
  };
}

test('harbor launch: quote failure skips confirmation and executes turn.run(steps) directly without batch', async (t) => {
  const h = await mountHarbor(t, {
    quoteManyImpl: async () => { throw Object.assign(new Error('no estimate'), { code: 'UNSUPPORTED' }); },
  });
  const ask = h.buttonByText('問港務長');
  assert.ok(ask, 'ask button rendered');
  assert.equal(ask.disabled, false, 'ask button enabled');

  ask.click();
  await flush();

  assert.equal(h.callsOf('open').length, 0, 'no batch.open when quote fails');
  assert.equal(h.callsOf('run').length, 1, 'sdk.context.run executed directly');
  assert.equal(h.callsOf('run')[0][3]?.batchId, undefined, 'no batchId attached');
  assert.match(h.note.textContent, /港邊起霧。/);
  assert.match(h.note.textContent, /扣了 14 點/);
});

test('harbor launch: unpriced quote (null maxCharge) executes directly without batch', async (t) => {
  const h = await mountHarbor(t, {
    quoteManyImpl: async (items) => items.map(() => ({ ok: true, quote: { expectedCharge: null, maxCharge: null, expiresAt: null } })),
  });
  const ask = h.buttonByText('問港務長');
  assert.equal(ask.disabled, false);

  ask.click();
  await flush();

  assert.equal(h.callsOf('open').length, 0);
  assert.equal(h.callsOf('run').length, 1);
  assert.match(h.note.textContent, /港務長的預報已生效，扣了 14 點/);
});

test('harbor launch: expired quote at confirm time falls back to direct turn.run(steps) without batch or unknown error', async (t) => {
  const h = await mountHarbor(t, {
    quoteManyImpl: async (items) => items.map(() => ({
      ok: true,
      quote: { expectedCharge: 12, maxCharge: 50, expiresAt: new Date(Date.now() + 30).toISOString() },
    })),
  });
  const ask = h.buttonByText('問港務長');
  assert.equal(ask.disabled, false);

  ask.click();
  await flush();

  const okBtn = h.buttonByText('確定');
  assert.ok(okBtn, 'confirmation prompt shown while quote is still valid');
  await new Promise((r) => setTimeout(r, 60));
  okBtn.click();
  await flush();

  assert.equal(h.callsOf('open').length, 0, 'expired quote must not open a batch');
  assert.equal(h.callsOf('run').length, 1, 'expired quote falls back to direct turn.run(steps)');
  assert.doesNotMatch(h.note.textContent, /以港務長分頁的紀錄為準/);
  assert.match(h.note.textContent, /扣了 14 點/);
});

test('harbor launch: capability_missing from plan shows clean failed notice without spending or unknown wording', async (t) => {
  const h = await mountHarbor(t);
  const ask = h.buttonByText('問港務長');
  assert.equal(ask.disabled, false);

  // Drop contexts capability right before click so game.turn.plan returns capability_missing.
  h.setContextsCap(false);
  ask.click();
  await flush();

  assert.equal(h.callsOf('open').length, 0);
  assert.equal(h.callsOf('run').length, 0);
  assert.equal(h.note.textContent, '這一步沒有完成，沒有扣點。');
});

test('harbor launch: valid unexpired quote honors cancel (no spend) and confirm (batched run)', async (t) => {
  const h = await mountHarbor(t);
  const ask = h.buttonByText('問港務長');
  assert.equal(ask.disabled, false);

  ask.click();
  await flush();
  const cancelBtn = h.buttonByText('取消');
  assert.ok(cancelBtn);
  cancelBtn.click();
  await flush();
  assert.equal(h.callsOf('open').length, 0);
  assert.equal(h.callsOf('run').length, 0);

  ask.click();
  await flush();
  const okBtn = h.buttonByText('確定');
  assert.ok(okBtn);
  okBtn.click();
  await flush();
  assert.equal(h.callsOf('open').length, 1);
  assert.equal(h.callsOf('open')[0][1].maxCharge, 100);
  assert.equal(h.callsOf('run').length, 1);
  assert.match(h.note.textContent, /扣了 14 點/);
});
