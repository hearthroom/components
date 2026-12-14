import { byteLength, canonical, clone, executionId, hashState, initialMachine } from './state.mjs';

const META = 'hg-meta';
const PENDING = 'hg-pending';
const KEYS = Array.from({ length: 6 }, (_, index) => 'hg-' + index);
const MAX_VALUE = 64 * 1024;
const MAX_HG = 8 * 1024;
const PAGE_LIMIT = 100;

export async function readHistory(sdk, content = false) {
  if (!sdk.history?.capabilities().available) return null;
  const items = [];
  let revision;
  let conversationKey;
  let cursor;
  do {
    const page = await sdk.history.list({ limit: PAGE_LIMIT, content, ...(cursor ? { cursor, revision } : {}) });
    if (revision !== undefined && (page.revision !== revision || page.conversationKey !== conversationKey)) return null;
    ({ revision, conversationKey } = page);
    items.push(...page.items);
    cursor = page.cursor;
    if (page.complete) return { conversationKey, revision, items };
  } while (cursor);
  return null;
}

async function readContexts(sdk) {
  if (!sdk.capabilities?.().contexts) return [];
  if (!sdk.context?.instances || !sdk.context.list) return null;
  const scopes = await sdk.context.instances();
  return Promise.all(scopes.map(async ({ context, instance, source }) => {
    const entries = [];
    let afterSeq = 0;
    for (;;) {
      const page = await sdk.context.list(context, { instance, source, afterSeq, limit: PAGE_LIMIT });
      entries.push(...page.entries);
      if (page.entries.length < PAGE_LIMIT || page.nextAfterSeq <= afterSeq) break;
      afterSeq = page.nextAfterSeq;
    }
    return { context, instance, source, entries };
  }));
}

export function contextKey(scope) {
  return canonical([scope.context, scope.instance ?? '', scope.source ?? 'card']);
}

function splitSnapshot(text) {
  if (byteLength(text) > 3 * MAX_VALUE) return null;
  const chunks = [];
  let chunk = '';
  let size = 2; // JSON string delimiters used by sdk.save.
  for (const character of text) {
    const sizeOfCharacter = byteLength(JSON.stringify(character)) - 2;
    if (size + sizeOfCharacter > MAX_VALUE) {
      chunks.push(chunk);
      chunk = '';
      size = 2;
    }
    chunk += character;
    size += sizeOfCharacter;
  }
  if (chunk) chunks.push(chunk);
  return chunks.length <= 3 ? chunks : null;
}

function validIndex(value, gameId) {
  if (!value || value.version !== 1 || value.game !== gameId || !Array.isArray(value.entries) ||
      value.entries.length > KEYS.length) throw new Error('Invalid save index');
  const keys = new Set();
  const slots = new Set();
  for (const row of value.entries) {
    if (typeof row.slot !== 'string' || slots.has(row.slot) || !Array.isArray(row.keys) ||
        !row.keys.length || row.keys.length > 3 || row.keys.some((key) => !KEYS.includes(key) || keys.has(key)) ||
        new Set(row.keys).size !== row.keys.length) throw new Error('Invalid snapshot index entry');
    slots.add(row.slot);
    for (const key of row.keys) keys.add(key);
  }
  return value;
}

export function saveSystem(runtime) {
  const { def, sdk, emit } = runtime;
  let writer = Promise.resolve();
  let positionConversation;
  let currentPosition;
  const writes = [];
  let writeQueue = Promise.resolve();

  // One monotonic paid position per context scope and conversation. A settled
  // receipt outranks its earlier admission even when the request seq is equal.
  const paidByConversation = new Map();
  let statePosition;
  let lastChecked;

  function sameRoute(a, b) {
    return a?.conversation === b?.conversation &&
      (!a?.historyKey || !b?.historyKey || a.historyKey === b.historyKey);
  }

  function observePaid(position) {
    if (!position?.conversation || !position.paid?.length) return;
    let known = paidByConversation.get(position.conversation);
    if (!known) paidByConversation.set(position.conversation, known = new Map());
    for (const cursor of position.paid) {
      const identity = canonical([cursor.key, cursor.seq, cursor.callId]);
      const before = known.get(identity);
      if (!before || (cursor.settled && !before.settled)) known.set(identity, cursor);
    }
  }

  function latestPaid(cursors) {
    const latest = new Map();
    for (const cursor of cursors) {
      const previous = latest.get(cursor.key);
      if (!previous || cursor.seq > previous.seq) latest.set(cursor.key, cursor);
    }
    return [...latest.values()];
  }

  function paidCursors(contexts) {
    const cursors = [];
    const prefix = `hg:${def.id}:`;
    for (const scope of contexts) {
      if ((scope.source ?? 'card') !== 'card') continue;
      const key = contextKey(scope);
      const terminals = new Map(scope.entries.filter(entry => entry.role === 'assistant' && entry.settled === true)
        .map(entry => [entry.callId, entry.seq]));
      for (const request of scope.entries) {
        const operation = request.vars?.hg?.operation;
        if (request.role !== 'user' || !request.callId || typeof operation !== 'string' || !operation.startsWith(prefix)) continue;
        const terminalSeq = terminals.get(request.callId);
        cursors.push({ key, seq: request.seq, callId: request.callId, operation,
          settled: terminalSeq > request.seq,
          ...(terminalSeq > request.seq ? { terminalSeq } : {}) });
      }
    }
    return cursors;
  }

  function includesPaid(position, cursor) {
    const represented = position?.paid?.find(row => row.key === cursor.key);
    if (represented) {
      return represented.seq > cursor.seq || (represented.seq === cursor.seq &&
        represented.callId === cursor.callId && (!cursor.settled || represented.settled));
    }
    if (position?.paid) return false;
    // Older checkpoints recorded the history tail but no explicit paid cursor.
    const tail = position?.contexts?.find(row => row.key === cursor.key);
    return Boolean(tail && tail.seq >= (cursor.terminalSeq ?? cursor.seq) &&
      (tail.seq > (cursor.terminalSeq ?? cursor.seq) || tail.callId === cursor.callId));
  }

  function paidConflict(position, operation, allowSettledReceipt = false) {
    if (!position) return null;
    if (runtime.capabilities().saves) {
      observePaid(currentJournal(position)?.position);
      for (const entry of index().entries) {
        if (entry.position && sameRoute(entry.position, position)) observePaid(entry.position);
      }
    }
    let ownSettled = false;
    for (const cursor of paidByConversation.get(position.conversation)?.values() ?? []) {
      if (includesPaid(position, cursor)) continue;
      if (operation?.channel === 'context' && operation.key === cursor.operation &&
          cursor.key === contextKey({ context: operation.context, instance: operation.instance })) {
        ownSettled ||= cursor.settled && !allowSettledReceipt;
      } else {
        return 'newer_progress';
      }
    }
    return ownSettled ? 'settled_pending' : null;
  }

  function hasVerifiedAnchors(position) {
    return !position || !lastChecked || !sameRoute(position, lastChecked.position) ||
      contextAnchorsMatch(position, lastChecked);
  }

  function guardPaid(position, operation, source = position) {
    const conflict = paidConflict(position, operation) ?? (!hasVerifiedAnchors(source) ? 'progress_unverified' : null);
    if (conflict) throw Object.assign(new Error('Paid progress could not be preserved by the write'), { code: conflict });
  }

  function guardStateWrite(position, operation) {
    guardPaid(position, operation, statePosition ?? position);
  }

  function representedPosition(position, source = statePosition) {
    const paid = [...(paidByConversation.get(position?.conversation)?.values() ?? [])];
    return { ...position, paid: latestPaid(paid.filter(cursor => sameRoute(source, position) && includesPaid(source, cursor))) };
  }

  function adoptPosition(position) {
    statePosition = position;
    observePaid(position);
  }

  function stateBehind() {
    return currentPosition && (!hasVerifiedAnchors(statePosition) ||
      Boolean(paidConflict(representedPosition(currentPosition))));
  }

  function settlePosition(position, operation) {
    const paid = (position.paid ?? []).map(cursor => cursor.operation === operation.key
      ? { ...cursor, settled: true } : cursor);
    const settled = { ...position, paid };
    adoptPosition(settled);
    return settled;
  }

  function set(key, value, position, operation, { remove = false, source = position } = {}) {
    const epoch = runtime.epoch;
    const next = writeQueue.then(async () => {
      while (writes.length && writes[0] <= Date.now() - 60000) writes.shift();
      if (writes.length === 20) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, writes[0] + 60000 - Date.now())));
        while (writes.length && writes[0] <= Date.now() - 60000) writes.shift();
      }
      if (epoch !== runtime.epoch) throw new Error('Conversation changed');
      guardPaid(position, operation, source);
      if (remove) {
        await sdk.save.remove(key);
      } else {
        writes.push(Date.now());
        await sdk.save.set(key, value);
      }
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  function get(key) {
    return sdk.save?.get(key);
  }

  function journals() {
    const saved = get(PENDING);
    if (saved?.journals) return saved.journals;
    return saved?.position ? [saved] : [];
  }

  const sameConversation = (task, position) => task.game === def.id &&
    task.position?.conversation === position?.conversation &&
    (!task.position?.historyKey || !position?.historyKey || task.position.historyKey === position.historyKey);

  function currentJournal(position = currentPosition) {
    return position ? journals().find((task) => sameConversation(task, position)) : undefined;
  }

  function index() {
    const value = get(META);
    return value == null ? { version: 1, game: def.id, entries: [] } : validIndex(clone(value), def.id);
  }

  async function capture({ context = true } = {}) {
    const epoch = runtime.epoch;
    const [history, archive, contexts] = await Promise.all([
      readHistory(sdk).catch(() => null),
      sdk.archive?.list().catch(() => null),
      context ? readContexts(sdk).catch(() => null) : Promise.resolve([]),
    ]);
    const current = archive?.items?.find((item) => item.isCurrent);
    const conversation = current?.id ?? positionConversation;
    if ((!conversation && !history?.conversationKey) || (!history && current?.messageCount !== 0) || !contexts) return null;
    const position = {
      conversation: conversation ?? history.conversationKey,
      message: history?.items.at(-1)?.id ?? null,
      historyKey: history?.conversationKey ?? null,
      contexts: contexts.map((scope) => {
        const last = scope.entries.at(-1);
        return { key: contextKey(scope), seq: last?.seq ?? 0, callId: last?.callId ?? null };
      }),
    };
    const observed = { position, history, contexts, contextRead: context };
    if (epoch === runtime.epoch) {
      if (context) {
        const paid = paidCursors(contexts);
        position.paid = latestPaid(paid);
        observePaid({ ...position, paid });
        lastChecked = observed;
      }
      currentPosition = position;
    }
    return observed;
  }

  function contextAnchorsMatch(old, now) {
    return !now.contextRead || old.contexts.every(({ key, seq, callId }) => seq === 0 || now.contexts.some((scope) => (
      contextKey(scope) === key && scope.entries.some((entry) => entry.seq === seq && (!callId || entry.callId === callId))
    )));
  }

  function positionMatches(old, now) {
    if (!old || !now || old.conversation !== now.position.conversation) return false;
    if (old.historyKey && old.historyKey !== now.history?.conversationKey) return false;
    if (old.message && !now.history?.items.some((item) => item.id === old.message)) return false;
    return contextAnchorsMatch(old, now);
  }

  function snapshot() {
    return {
      game: def.id,
      saveVersion: def.saveVersion,
      componentVersions: runtime.componentSaveVersions,
      execution: runtime.execution,
      machine: clone(runtime.machine),
    };
  }

  async function turnFrame(position) {
    const frame = snapshot();
    return { ...frame, position, stateHash: await hashState(frame.machine.state) };
  }

  async function readTurnFrame(frame, now) {
    if (!frame || !positionMatches(frame.position, now) || await hashState(frame.machine.state) !== frame.stateHash) return null;
    return { record: frame, machine: parseSnapshot(frame) };
  }

  function parseSnapshot(data) {
    if (data.game !== def.id || !Number.isSafeInteger(data.saveVersion) || data.saveVersion < 1 ||
        data.saveVersion > def.saveVersion || typeof data.execution !== 'string') throw new Error('Unsupported save');
    const machine = data.machine;
    if (!machine || typeof machine.seed !== 'string' || !Number.isSafeInteger(machine.rng) ||
        machine.rng < 0 || machine.rng > 0xffffffff || !Number.isSafeInteger(machine.g) ||
        machine.g < 0 || !Number.isSafeInteger(machine.turn) || machine.turn < 0) throw new Error('Invalid snapshot');
    if (data.saveVersion < def.saveVersion) {
      if (!def.migrate) throw new Error('No migration for this save');
      return { ...machine, state: clone(def.migrate(data.saveVersion, clone(machine.state))) };
    }
    return clone(machine);
  }

  async function readSnapshot(entry) {
    const chunks = entry.keys.map((key) => get(key));
    if (chunks.some((chunk) => typeof chunk !== 'string')) return null;
    try {
      const record = JSON.parse(chunks.join(''));
      if (await hashState(record) !== entry.integrity || await hashState(record.machine.state) !== record.stateHash) return null;
      return { record, machine: parseSnapshot(record) };
    } catch {
      return null;
    }
  }

  async function writeCheckpoint(label, frame, framePosition, epoch, completion) {
    if (!runtime.routeReady || !runtime.capabilities().saves) return { ok: false, reason: 'denied' };
    const now = await capture();
    if (!now || epoch !== runtime.epoch) return { ok: false, reason: 'denied' };
    const position = representedPosition(now.position, framePosition);
    if (paidConflict(position) || !hasVerifiedAnchors(framePosition)) return { ok: false, reason: 'denied' };
    const stateHash = await hashState(frame.machine.state);
    const record = { ...frame, stateHash, position, ...(completion ? { completion } : {}) };
    const text = canonical(record);
    const chunks = splitSnapshot(text);
    if (!chunks) {
      emit('save:over-budget', { bytes: byteLength(text) });
      return { ok: false, reason: 'over-budget' };
    }
    try {
      const old = index();
      // Preserve every indexed chunk until the next index commits. Like the
      // seed's retained store, evict the least recent checkpoints as capacity
      // fills. Keep a full bank free for the next atomic replacement.
      const protectedSlots = new Set(journals().filter((task) => !task.completed &&
        (!completion || !sameConversation(task, now.position))).map((task) => task.slot));
      const occupied = new Set(old.entries.flatMap((entry) => entry.keys));
      const keys = KEYS.filter((key) => !occupied.has(key)).slice(0, chunks.length);
      const protectedChunks = old.entries.filter((entry) => protectedSlots.has(entry.slot))
        .reduce((count, entry) => count + entry.keys.length, 0);
      let retainBudget = 3 - chunks.length - protectedChunks;
      if (keys.length !== chunks.length || retainBudget < 0) {
        emit('save:over-budget', { bytes: byteLength(text) });
        return { ok: false, reason: 'over-budget' };
      }
      const entries = [];
      for (const row of old.entries.toReversed()) {
        if (protectedSlots.has(row.slot)) entries.unshift(row);
        else if (row.keys.length <= retainBudget) {
          entries.unshift(row);
          retainBudget -= row.keys.length;
        }
      }
      const entry = {
        slot: executionId(), keys, bytes: byteLength(text), conversation: position.conversation,
        position: { conversation: position.conversation, historyKey: position.historyKey, paid: position.paid },
        turn: frame.machine.turn, integrity: await hashState(record),
        ...(label === undefined ? {} : { label: String(label).slice(0, 100) }),
      };
      for (let i = 0; i < keys.length; i++) {
        if (runtime.epoch !== epoch) return { ok: false, reason: 'denied' };
        await set(keys[i], chunks[i], position, undefined, { source: framePosition });
      }
      if (runtime.epoch !== epoch) return { ok: false, reason: 'denied' };
      await set(META, { ...old, entries: [...entries, entry] }, position, undefined, { source: framePosition });
      emit('save:written', { slot: entry.slot, bytes: entry.bytes });
      return { ok: true, bytes: entry.bytes, entry, record };
    } catch {
      return { ok: false, reason: 'denied' };
    }
  }

  function checkpoint(label, completion) {
    const frame = snapshot();
    const framePosition = statePosition ?? null;
    const epoch = runtime.epoch;
    const started = writer.then(() => writeCheckpoint(label, frame, framePosition, epoch, completion));
    writer = started.catch(() => {});
    return started;
  }

  async function guardedCheckpoint(label) {
    if (runtime.busy || runtime.progressLock) return { ok: false, reason: 'denied' };
    const epoch = runtime.epoch;
    const result = await checkpoint(label);
    if (result.ok && epoch === runtime.epoch && currentJournal()?.completed) await clearPending(currentPosition, true);
    return result.ok ? { ok: true, bytes: result.bytes } : result;
  }

  function baseline(record) {
    return { kind: 'snapshot', g: record.machine.g, hash: record.stateHash };
  }

  async function coldReplay(now, available) {
    const segments = now?.contexts.filter((scope) => (scope.source ?? 'card') === 'card').flatMap((scope) => scope.entries
      .filter((entry) => entry.role === undefined || entry.role === 'user')
      .map((entry) => entry.vars?.hg).filter(Boolean).map((segment) =>
        segment.base?.kind === 'snapshot' && segment.commands === undefined && segment.through === undefined
          ? { ...segment, from: segment.base.g + 1, through: segment.base.g, commands: [] } : segment)) ?? [];
    if (!segments.length || segments.some((segment) => segment.broken)) return null;

    const latest = segments.reduce((left, right) => left.through >= right.through ? left : right);
    const base = latest.base;
    if (!base || !Number.isSafeInteger(base.g) || !Number.isSafeInteger(latest.through) || base.g > latest.through) return null;
    let machine;
    let position = { ...now.position, paid: [] };
    if (base.kind === 'initial' && base.g === 0 && typeof base.seed === 'string') {
      machine = initialMachine(def, base.seed);
    } else if (base.kind === 'snapshot') {
      const match = available.find((item) => item.record.stateHash === base.hash && item.record.machine.g === base.g);
      if (!match) return null;
      machine = match.machine;
      position = match.record.position;
    } else {
      return null;
    }

    const bySequence = new Map();
    for (const segment of segments) {
      if (!Array.isArray(segment.commands) || !Number.isSafeInteger(segment.from) ||
          !Number.isSafeInteger(segment.through) || segment.through - segment.from + 1 !== segment.commands.length) return null;
      if (canonical(segment.base) !== canonical(base)) {
        if (segment.through <= base.g) continue;
        return null;
      }
      for (const [offset, row] of segment.commands.entries()) {
        if (row.g !== segment.from + offset) return null;
        if (row.g <= machine.g) continue;
        if (bySequence.has(row.g) && canonical(row) !== canonical(bySequence.get(row.g))) return null;
        bySequence.set(row.g, row);
      }
    }
    const rows = [...bySequence.values()].sort((a, b) => a.g - b.g);
    if (rows.length !== latest.through - machine.g) return null;
    try {
      return { machine: runtime.engine.replay(machine, rows), replayBase: machine, rows, base, position };
    } catch {
      return null;
    }
  }

  async function restore(slot, { manual = false } = {}) {
    if (runtime.busy || runtime.progressLock) return false;
    const epoch = ++runtime.epoch;
    try {
      const now = await capture({ context: manual === true });
      const entries = runtime.capabilities().saves ? index().entries.toReversed() : [];
      const available = [];
      const journal = !slot && runtime.capabilities().saves ? currentJournal(now?.position) : null;
      if (journal?.compact && journal.game === def.id && positionMatches(journal.position, now) && await pendingBase(journal, now, epoch)) {
        return true;
      }
      for (const entry of entries) {
        const found = await readSnapshot(entry);
        if (!found || !positionMatches(found.record.position, now)) continue;
        available.push(found);
        if (slot && entry.slot !== slot) continue;
        if (runtime.epoch !== epoch) return false;
        if (paidConflict(found.record.position)) continue;
        adoptPosition(found.record.position);
        runtime.adopt(found.machine, baseline(found.record));
        return true;
      }
      if (!slot && manual === true) {
        const result = await coldReplay(now, available);
        if (result && runtime.epoch === epoch) {
          adoptPosition(result.position);
          runtime.adopt(result.machine, result.base, result.rows, result.replayBase);
          return true;
        }
      }
    } catch { /* invalid or unavailable storage has no authoritative state */ }
    if (runtime.epoch === epoch) emit('save:missing', {});
    return false;
  }

  async function completed(task, now, epoch) {
    for (const entry of index().entries.toReversed()) {
      const found = await readSnapshot(entry);
      if (found?.record.completion?.execution === task.execution && found.record.completion.turn === task.turn &&
          positionMatches(found.record.position, now) && epoch === runtime.epoch && !paidConflict(found.record.position)) {
        adoptPosition(found.record.position);
        runtime.adopt(found.machine, baseline(found.record));
        return true;
      }
    }
    return false;
  }

  async function pendingBase(task, now, epoch, { recovery = false } = {}) {
    const entry = task.frame ? null : index().entries.find((row) => row.slot === task.slot);
    const found = task.frame ? await readTurnFrame(task.frame, now) : entry ? await readSnapshot(entry) : null;
    if (epoch !== runtime.epoch || !found || !positionMatches(task.position, now) ||
        !positionMatches(found.record.position, now) || paidConflict(task.position, task.inFlight, recovery)) return false;
    adoptPosition(task.position);
    const machine = runtime.engine.replay(found.machine, task.commands);
    machine.turn = Math.max(machine.turn, task.turn);
    runtime.adopt(machine, task.replayBaseline, task.commands.slice(), found.machine,
      task.completed ? executionId() : task.execution, task.sentThrough);
    runtime.carry = task.carry ?? [];
    return true;
  }

  async function writePending(task) {
    const records = journals().filter((old) => !sameConversation(old, task.position));
    records.push(clone(task));
    const packed = packJournals(records);
    const bytes = byteLength(canonical(packed));
    if (bytes > MAX_VALUE) {
      emit('save:over-budget', { bytes });
      throw new Error('Pending turn exceeds the storage budget');
    }
    await set(PENDING, packed, task.position, task.inFlight);
  }

  const packJournals = (records) => records.length === 1 ? records[0] : { journals: records };

  async function clearPending(position = currentPosition, includeCompleted = false) {
    const records = journals();
    const remaining = records.filter((task) => !sameConversation(task, position) || task.completed && !includeCompleted);
    if (remaining.length === records.length) return;
    const represented = representedPosition(position);
    if (remaining.length) await set(PENDING, packJournals(remaining), represented);
    else await set(PENDING, undefined, represented, undefined, { remove: true });
  }

  async function packet(allowCheckpoint = true, operation) {
    const identity = { execution: runtime.execution, ...(operation ? { operation } : {}) };
    const build = () => ({
      ...identity,
      base: runtime.base,
      from: runtime.sentThrough + 1,
      through: runtime.machine.g,
      commands: [...runtime.carry, ...runtime.rows].filter((row) => row.g > runtime.sentThrough),
    });
    let hg = build();
    if (!runtime.broken && byteLength(canonical(hg)) <= MAX_HG) return hg;
    if (allowCheckpoint && !runtime.broken) {
      const result = await checkpoint();
      if (result.ok) {
        runtime.base = baseline(result.record);
        runtime.sentThrough = result.record.machine.g;
        hg = build();
        if (byteLength(canonical(hg)) <= MAX_HG) return hg;
      }
    }
    if (allowCheckpoint) runtime.broken = true;
    return { broken: true, ...identity };
  }

  function slots() {
    try {
      return index().entries.map(({ slot, turn, label, bytes, conversation }) => ({
        slot, turn, bytes, conversation, ...(label === undefined ? {} : { label }),
      }));
    } catch {
      return [];
    }
  }

  async function importSnapshot(text) {
    if (runtime.busy || runtime.progressLock || typeof text !== 'string' || byteLength(text) > 3 * MAX_VALUE) return false;
    try {
      const data = JSON.parse(text);
      const machine = parseSnapshot(data);
      const hash = await hashState(machine.state);
      if (runtime.busy || runtime.progressLock) return false;
      const position = currentPosition && { ...currentPosition, paid: [] };
      if (paidConflict(position)) return false;
      adoptPosition(position);
      runtime.adopt(machine, { kind: 'snapshot', g: machine.g, hash });
      return true;
    } catch {
      return false;
    }
  }

  function startNew(seed = executionId()) {
    if (runtime.busy || runtime.progressLock || stateBehind() || typeof seed !== 'string') return false;
    runtime.epoch++;
    runtime.adopt(initialMachine(def, seed), { kind: 'initial', seed, g: 0 });
    return true;
  }

  return {
    api: { checkpoint: guardedCheckpoint, restore, slots, startNew,
      export: () => canonical(snapshot()),
      import: importSnapshot },
    capture, positionMatches, pendingBase, completed, writePending, clearPending, packet, checkpoint, turnFrame, baseline,
    adoptPosition, settlePosition, representedPosition, paidConflict, guardStateWrite, stateBehind,
    pending: (position) => {
      const task = currentJournal(position);
      return task?.completed ? null : task;
    },
    conversation: (id) => { positionConversation = id; currentPosition = undefined; },
  };
}
