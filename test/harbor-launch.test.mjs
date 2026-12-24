// Native tests for cards/harbor/launch.mjs exercising the real launch module against
// real game-core + engine-three harbor template: 1-click direct turn.run(steps) with
// zero quote/batch/cost copy, clean capability_missing / INSUFFICIENT / MODEL_UNSUPPORTED
// handling, and settled zero vs charged failure messages without dollar/credit amounts.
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
      offerRestore: () => { globalThis.harborOffers = (globalThis.harborOffers ?? 0) + 1; },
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

// Waits for the ask to finish: the note leaves the "asking" line. A fixed number of
// event-loop turns is not enough on slower CI machines.
async function answered(h, ms = 5000) {
  const end = Date.now() + ms;
  while (h.note.textContent === '' || h.note.textContent === '港務長正在看天色…') {
    if (Date.now() > end) throw new Error('the ask never finished: ' + JSON.stringify(h.note.textContent));
    await new Promise((r) => setImmediate(r));
  }
}

async function mountHarbor(t, { runImpl, prepare } = {}) {
  globalThis.harborOffers = 0;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, stageEl, findButtons } = makeDom();
  const f = fixture();
  let contextsCap = true;

  f.sdk.capabilities = () => ({ contexts: contextsCap });
  f.sdk.user = { get: () => ({ locale: 'zh-Hant' }) };
  f.sdk.stage = { open: () => {}, el: () => stageEl };
  f.sdk.context.instances = async () => [{ context: 'harbormaster', instance: '', source: 'card' }];
  f.sdk.context.quoteMany = async () => {
    f.calls.push(['plan']);
    throw new Error('quoteMany should not be called');
  };
  f.sdk.context.quote = async () => {
    f.calls.push(['quote']);
    throw new Error('quote should not be called');
  };
  f.sdk.context.run = async (id, vars, opts) => {
    f.calls.push(['run', id, vars, opts]);
    if (runImpl) return runImpl(id, vars, opts, f);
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

  prepare?.(f);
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

test('harbor launch: clicking ask runs directly without quote, confirmation dialog, batch, or credit amount', async (t) => {
  const h = await mountHarbor(t);
  const ask = h.buttonByText('問港務長');
  assert.ok(ask, 'ask button rendered');
  assert.equal(ask.disabled, false, 'ask button enabled');

  ask.click();
  await answered(h);

  assert.equal(h.callsOf('plan').length, 0, 'no quoteMany called');
  assert.equal(h.callsOf('quote').length, 0, 'no quote called');
  assert.equal(h.callsOf('open').length, 0, 'no batch.open called');
  assert.equal(h.callsOf('run').length, 1, 'sdk.context.run executed directly');
  assert.equal(h.callsOf('run')[0][3]?.batchId, undefined);
  assert.equal(h.buttonByText('確定'), undefined, 'no confirmation dialog shown');
  assert.match(h.note.textContent, /港邊起霧。/);
  assert.match(h.note.textContent, /港務長的預報已生效。/);
  assert.doesNotMatch(h.note.textContent, /14|點|積分|預估|最多/);
});

test('harbor launch: capability_missing shows clean zero-charge notice without spending', async (t) => {
  const h = await mountHarbor(t);
  const ask = h.buttonByText('問港務長');
  assert.equal(ask.disabled, false);

  h.setContextsCap(false);
  ask.click();
  await answered(h);

  assert.equal(h.callsOf('open').length, 0);
  assert.equal(h.callsOf('run').length, 0);
  assert.equal(h.note.textContent, '這一步沒有完成，沒有扣點。');
});

test('harbor launch: INSUFFICIENT and MODEL_UNSUPPORTED show specific refusal messages without credit figures', async (t) => {
  const h1 = await mountHarbor(t, {
    runImpl: async () => { throw Object.assign(new Error('low'), { code: 'INSUFFICIENT' }); },
  });
  h1.buttonByText('問港務長').click();
  await answered(h1);
  assert.equal(h1.note.textContent, '積分不足，這一步沒有開始。');

  const h2 = await mountHarbor(t, {
    runImpl: async () => { throw Object.assign(new Error('no tools'), { code: 'MODEL_UNSUPPORTED' }); },
  });
  h2.buttonByText('問港務長').click();
  await answered(h2);
  assert.equal(h2.note.textContent, '這一步需要支援工具的模型，請更換模型後再試。');
});

// The chat's messages are answered only when `answer()` is called, while `slow.on` is set.
function slowReads(f, slow) {
  const { list } = f.sdk.history;
  slow.waiting = [];
  slow.answer = async () => { slow.on = false; for (const go of slow.waiting.splice(0)) go(); await flush(60); };
  f.sdk.history.list = async (...args) => { if (slow.on) await new Promise((resolve) => { slow.waiting.push(resolve); }); return list(...args); };
}

test('harbor launch: another chat is still being read: no new game can be pressed, and none is offered to restore', async (t) => {
  const slow = { on: false };
  const h = await mountHarbor(t, { prepare: (f) => slowReads(f, slow) });
  const fresh = h.buttonByText('新的一局');
  assert.equal(fresh.disabled, false);
  slow.on = true;
  h.f.transcript.id = 'another';
  h.f.emit('conversation:switch', { conversationId: 'another' });
  await flush();
  assert.equal(fresh.disabled, true);
  fresh.click();
  assert.equal(globalThis.harborOffers, 0);
  await slow.answer();
  assert.equal(fresh.disabled, false);
  assert.equal(globalThis.harborOffers, 0);
});

test('harbor launch: the player turns to another chat while the page opens: the game starts there once it is read', async (t) => {
  const slow = { on: true };
  const h = await mountHarbor(t, { prepare: (f) => slowReads(f, slow) });
  h.f.transcript.id = 'another';
  h.f.emit('conversation:switch', { conversationId: 'another' });
  await flush();
  // The first chat's messages come; those of the chat on the screen do not yet.
  assert.equal(slow.waiting.length, 2);
  slow.waiting.shift()();
  await flush(60);
  assert.equal(globalThis.harborOffers, 0, 'nothing is offered while it is read');
  await slow.answer();
  assert.equal(globalThis.harborOffers, 0);
  assert.equal(h.buttonByText('問港務長').disabled, false, 'the game has started');
});
