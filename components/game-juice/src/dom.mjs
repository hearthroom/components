// DOM helpers for official/game-juice: deduplicated stylesheet, floating-text node pool,
// WeakMap-tracked non-destructive flash overlays, and composed shake+punch transforms.
// Never uses innerHTML.

export const CSS_ID = 'hr-comp-game-juice-css';

const CSS = `@layer hr-comp{
.hr-juice-host{position:relative}
.hr-juice-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:18;user-select:none}
.hr-juice-pop{position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;font-family:var(--hr-juice-font,system-ui,-apple-system,sans-serif);font-size:18px;font-weight:800;line-height:1;letter-spacing:.01em;text-shadow:0 2px 0 var(--hr-juice-stroke,#14161c),0 -1px 0 var(--hr-juice-stroke,#14161c),1px 0 0 var(--hr-juice-stroke,#14161c),-1px 0 0 var(--hr-juice-stroke,#14161c),0 4px 12px rgba(0,0,0,.35);will-change:transform,opacity;display:none}
.hr-juice-pop[data-active="1"]{display:block}
.hr-juice-pop--crit{font-size:24px;letter-spacing:.03em}
.hr-juice-pop--coin{font-size:22px;letter-spacing:.02em}
.hr-juice-pop--combo{font-size:24px;letter-spacing:.03em}
.hr-juice-flash-host{position:relative}
.hr-juice-flash{position:absolute;inset:0;pointer-events:none;border-radius:inherit;z-index:17;will-change:opacity}
}`;

// Per-element reference counting for overlapping flashes (works with real HTMLCollection).
const flashHostState = new WeakMap();

// Shared per-element transform composer so applyShake() and punch() never clobber each other.
const transformSlots = new WeakMap();

export function injectJuiceCss(doc) {
  if (!doc || typeof doc.getElementById !== 'function' || !doc.head) return;
  if (doc.getElementById(CSS_ID)) return;
  const style = doc.createElement('style');
  style.id = CSS_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}

export function isElementLike(target) {
  return !!target && typeof target === 'object' && typeof target.style === 'object' && target.style !== null;
}

export function setTransformSlot(el, slotName, value) {
  if (!isElementLike(el)) return;
  let rec = transformSlots.get(el);
  if (!rec) {
    if (!value) return;
    rec = { base: el.style.transform || '', shake: '', punch: '' };
    transformSlots.set(el, rec);
  }
  rec[slotName] = value || '';
  if (!rec.shake && !rec.punch) {
    el.style.transform = rec.base;
    transformSlots.delete(el);
    return;
  }
  const parts = [];
  if (rec.base) parts.push(rec.base);
  if (rec.shake) parts.push(rec.shake);
  if (rec.punch) parts.push(rec.punch);
  el.style.transform = parts.join(' ');
}

export function createFloatingPool(container, maxFloatingTexts) {
  if (!container || !container.ownerDocument) return null;
  const doc = container.ownerDocument;
  injectJuiceCss(doc);
  const addedHostClass = !container.classList?.contains?.('hr-juice-host');
  container.classList?.add?.('hr-juice-host');
  const layer = doc.createElement('div');
  layer.className = 'hr-juice-layer';
  layer.setAttribute('aria-hidden', 'true');
  container.appendChild(layer);

  const slots = [];

  function setActiveAttr(node, val) {
    node.setAttribute?.('data-active', val);
    if (node.dataset) node.dataset.active = val;
  }

  function acquire() {
    for (const s of slots) {
      if (!s.active) return s;
    }
    if (slots.length < maxFloatingTexts) {
      const node = doc.createElement('span');
      node.className = 'hr-juice-pop';
      setActiveAttr(node, '0');
      layer.appendChild(node);
      const slot = {
        node,
        active: false,
        age: 0,
        durationMs: 700,
        x: 0,
        y: 0,
        risePx: 42,
        driftX: 0,
        scale: 1,
        reduced: false,
        seq: 0,
      };
      slots.push(slot);
      return slot;
    }
    // Pool full: recycle the oldest active slot to cap DOM nodes and GC.
    let oldest = slots[0];
    for (let i = 1; i < slots.length; i++) {
      if (slots[i].seq < oldest.seq) oldest = slots[i];
    }
    return oldest;
  }

  function renderSlot(slot) {
    const p = Math.min(1, slot.age / Math.max(1, slot.durationMs));
    let yOff = 0;
    let xOff = 0;
    let sc = slot.scale;
    let opacity = 1;

    if (slot.reduced) {
      opacity = p < 0.15 ? p / 0.15 : p > 0.7 ? Math.max(0, (1 - p) / 0.3) : 1;
    } else {
      // Punchy elastic pop-in (0.45 -> 1.46 overshoot -> 0.94 -> 1.0), snappy rise, clean fade.
      let popEase = 1;
      if (p < 0.14) {
        const u = p / 0.14;
        popEase = 0.45 + 1.01 * (1 - (1 - u) ** 2);
      } else if (p < 0.30) {
        const u = (p - 0.14) / 0.16;
        popEase = 1.46 - 0.52 * u;
      } else if (p < 0.42) {
        const u = (p - 0.30) / 0.12;
        popEase = 0.94 + 0.06 * u;
      }
      sc = slot.scale * popEase;
      const riseEase = 1 - (1 - p) ** 2.6;
      yOff = -slot.risePx * riseEase;
      xOff = slot.driftX * p;
      opacity = p > 0.68 ? Math.max(0, (1 - p) / 0.32) : 1;
    }

    slot.node.style.transform = `translate3d(${(slot.x + xOff).toFixed(1)}px, ${(slot.y + yOff).toFixed(1)}px, 0) translate(-50%, -50%) scale(${sc.toFixed(3)})`;
    slot.node.style.opacity = opacity.toFixed(3);
  }

  let seq = 0;
  function spawn({ text, x, y, presetName, color, scale, durationMs, risePx, driftX, reduced }) {
    const slot = acquire();
    slot.active = true;
    slot.age = 0;
    slot.durationMs = Math.max(80, durationMs);
    slot.x = x;
    slot.y = y;
    slot.risePx = risePx;
    slot.driftX = driftX;
    slot.scale = scale;
    slot.reduced = reduced;
    slot.seq = ++seq;
    // Security invariant: always use textContent, never innerHTML.
    slot.node.textContent = String(text);
    slot.node.className = presetName ? `hr-juice-pop hr-juice-pop--${presetName}` : 'hr-juice-pop';
    slot.node.style.color = color;
    setActiveAttr(slot.node, '1');
    renderSlot(slot);
  }

  function step(dtMs) {
    let activeCount = 0;
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.age += dtMs;
      if (slot.age >= slot.durationMs) {
        slot.active = false;
        setActiveAttr(slot.node, '0');
        slot.node.style.opacity = '0';
        continue;
      }
      renderSlot(slot);
      activeCount++;
    }
    return activeCount;
  }

  function clear() {
    for (const slot of slots) {
      if (!slot.active) continue;
      slot.active = false;
      setActiveAttr(slot.node, '0');
      slot.node.style.opacity = '0';
    }
  }

  function countActive() {
    let n = 0;
    for (const s of slots) if (s.active) n++;
    return n;
  }

  function destroy() {
    for (const s of slots) {
      s.active = false;
      s.node.remove?.();
    }
    slots.length = 0;
    layer.remove?.();
    if (addedHostClass) container.classList?.remove?.('hr-juice-host');
  }

  return { spawn, step, clear, countActive, destroy };
}

export function attachDomFlash(el, color) {
  const doc = el.ownerDocument;
  if (!doc) return null;
  injectJuiceCss(doc);

  let hostRec = flashHostState.get(el);
  if (!hostRec) {
    const addedHostClass = !el.classList?.contains?.('hr-juice-flash-host');
    el.classList?.add?.('hr-juice-flash-host');
    hostRec = { count: 0, addedHostClass };
    flashHostState.set(el, hostRec);
  }
  hostRec.count++;

  const overlay = doc.createElement('div');
  overlay.className = 'hr-juice-flash';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.background = color;
  overlay.style.opacity = '0';
  el.appendChild(overlay);

  let cleaned = false;
  return {
    setOpacity(v) { overlay.style.opacity = v.toFixed(3); },
    cleanup() {
      if (cleaned) return;
      cleaned = true;
      overlay.remove?.();
      const rec = flashHostState.get(el);
      if (rec) {
        rec.count = Math.max(0, rec.count - 1);
        if (rec.count === 0) {
          if (rec.addedHostClass) el.classList?.remove?.('hr-juice-flash-host');
          flashHostState.delete(el);
        }
      }
    },
  };
}
