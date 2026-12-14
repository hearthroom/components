import { canonical, clone, executionId } from './state.mjs';
import { readHistory } from './saves.mjs';

const MAX_STEPS = 16;
const USER_CANCEL = Symbol('player cancelled');
const RECONCILE_ATTEMPTS = 2;
const modelFailures = new Set(['interrupted', 'stopped', 'failed', 'moderated', 'discarded']);
const deniedBeforeSend = new Set(['UNAUTHORIZED', 'INVALID_ARGS', 'NOT_SUPPORTED', 'BUSY', 'tool_mode_unsupported']);

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    function stop() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', stop, { once: true });
  });
}

export function turnSystem(runtime, saves) {
  const { def, sdk, emit } = runtime;
  let proposed;
  let unsent;
  let controller;
  const calls = [];

  const getStep = (name) => def.steps && Object.hasOwn(def.steps, name) ? def.steps[name] : undefined;
  const code = (error) => error?.code ?? 'NETWORK';

  function resultOf(task) {
    return {
      rows: clone(task.rows),
      charged: task.rows.some((row) => row.charged === null) ? null :
        task.rows.reduce((sum, row) => sum + row.charged, 0),
    };
  }

  function requiredCapability(step) {
    const supports = runtime.capabilities();
    const required = [...(def.requires ?? []), 'contexts'];
    if (step.channel === 'main' && step.tool) required.push('cardTools');
    return required.find((capability) => !supports[capability]);
  }

  async function vars(step, input, repair, allowCheckpoint) {
    const state = clone(runtime.machine.state);
    const projected = step.vars?.(state, input) ?? def.project?.(state, step.purpose) ?? {};
    return clone({ ...projected, ...(repair ? { hgRepair: repair } : {}), hg: await saves.packet(allowCheckpoint) });
  }

  async function plan(steps) {
    if (runtime.busy) throw new Error('A turn is already running');
    if (!runtime.routeReady) throw new Error('Restore or start a new game first');
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > MAX_STEPS) throw new Error('Plan requires 1–16 steps');
    await runtime.probe();
    const revision = runtime.revision;
    const epoch = runtime.epoch;
    const ordered = steps.map(({ step, input, instance }) => {
      const defStep = getStep(step);
      if (!defStep) throw new Error('Unknown step');
      return { step, version: defStep.version, input: clone(input ?? null), ...(instance === undefined ? {} : { instance }) };
    });
    const pendingQuotes = [];
    const rows = [];
    for (const [index, item] of ordered.entries()) {
      const step = getStep(item.step);
      const missing = requiredCapability(step);
      const row = { step: item.step, channel: step.channel, ok: !missing, expectedCharge: null };
      rows.push(row);
      if (missing) {
        emit('capability:missing', { capability: missing, step: item.step });
        row.code = 'capability_missing';
      } else if (step.channel === 'context') {
        pendingQuotes.push({ index, request: {
          id: step.context, vars: await vars(step, item.input, null, false),
          ...(item.instance === undefined ? {} : { instance: item.instance }),
        } });
      }
    }

    let maxCharge = 0;
    let expiresAt = null;
    if (pendingQuotes.length) {
      let values;
      try {
        values = await sdk.context.quoteMany(pendingQuotes.map(({ request }) => request));
      } catch (error) {
        values = pendingQuotes.map(() => ({ ok: false, code: code(error) }));
      }
      pendingQuotes.forEach(({ index }, offset) => {
        const result = values[offset];
        if (!result?.ok) Object.assign(rows[index], { ok: false, code: result?.code ?? 'NETWORK' });
        else {
          rows[index].expectedCharge = result.quote.expectedCharge;
          maxCharge += result.quote.maxCharge;
          const expiry = result.quote.expiresAt;
          if (expiry && (expiresAt === null || Date.parse(expiry) < Date.parse(expiresAt))) expiresAt = expiry;
        }
      });
    }
    const quote = {
      id: executionId(), maxCharge, expiresAt, steps: rows,
      expectedCharge: rows.some((row) => row.expectedCharge === null) ? null :
        rows.reduce((sum, row) => sum + row.expectedCharge, 0),
    };
    if (runtime.epoch !== epoch || runtime.revision !== revision) throw new Error('Turn quote is stale');
    proposed = { quote, steps: ordered, epoch, revision };
    emit('turn:quote', { quote });
    return clone(quote);
  }

  async function metered(invoke, signal) {
    for (;;) {
      signal?.throwIfAborted();
      const now = Date.now();
      while (calls.length && calls[0] <= now - 60000) calls.shift();
      if (calls.length < 30) {
        calls.push(now);
        break;
      }
      await wait(calls[0] + 60000 - now, signal);
    }
    try {
      return await invoke();
    } catch (error) {
      const seconds = Number(error?.data?.retryAfter ?? error?.retryAfter);
      if (['RATE_LIMITED', 'PAUSED'].includes(code(error)) && Number.isFinite(seconds) && seconds >= 0 && seconds <= 3600) {
        await wait(seconds * 1000, signal);
        return meteredOnce(invoke, signal);
      }
      throw error;
    }
  }

  async function meteredOnce(invoke, signal) {
    while (calls.length && calls[0] <= Date.now() - 60000) calls.shift();
    if (calls.length >= 30) {
      await wait(Math.max(0, calls[0] + 60000 - Date.now()), signal);
      return meteredOnce(invoke, signal);
    }
    signal?.throwIfAborted();
    calls.push(Date.now());
    return invoke();
  }

  function key(task, offset, attempt) {
    return ['hg', def.id, task.execution, task.turn, offset, attempt].join(':');
  }

  function row(task, offset, status, charged, settled, error) {
    const step = task.steps[offset].step;
    const channel = getStep(step).channel;
    const delivery = channel === 'main' && error === 'main_not_sent' ? 'not_sent' :
      channel === 'main' && status === 'unknown' ? 'unknown' : undefined;
    return { step, channel, status, charged, settled, ...(error ? { error } : {}), ...(delivery ? { delivery } : {}) };
  }

  function note(task, record) {
    task.rows.push(record);
    emit('turn:step', { ...record });
  }

  function fallback(step, item) {
    const action = step.fallback(clone(runtime.machine.state), clone(item.input));
    return action ? runtime.commit(action.name, action.args, 'system') : null;
  }

  function adoptModel(step, result) {
    const tool = result.toolCall;
    if (!tool?.valid || (step.tool && tool.name !== step.tool)) return { ok: false, error: 'invalid_tool_output' };
    return runtime.commit(tool.name, tool.args, 'model');
  }

  async function invokeContext(operation, signal) {
    let submitted = Boolean(operation.recovery);
    const invoke = (currentSignal) => metered(() => {
      submitted = true;
      return sdk.context.run(operation.context, clone(operation.vars), {
        batch: operation.batch,
        ...(operation.tool ? { tool: operation.tool } : {}),
        ...(operation.instance === undefined ? {} : { instance: operation.instance }),
        idempotencyKey: operation.key,
        ...(currentSignal ? { signal: currentSignal } : {}),
      });
    }, currentSignal);
    for (let attempt = 0; attempt < RECONCILE_ATTEMPTS; attempt++) {
      if (signal?.aborted) {
        return submitted ? null : { status: 'admission_denied', error: 'cancelled', settled: true, charged: 0 };
      }
      try {
        const response = await invoke(signal);
        if (response.settled && Number.isSafeInteger(response.charged) && response.charged >= 0) return response;
      } catch (error) {
        if (!submitted && signal?.aborted) return { status: 'admission_denied', error: 'cancelled', settled: true, charged: 0 };
        if (['PAUSED', 'RATE_LIMITED', 'CONTEXT_UNAVAILABLE', 'MODEL_UNSUPPORTED', 'INVALID_ARGS',
          'INSUFFICIENT', 'CHARGE_LIMIT', 'BATCH_CLOSED', 'NOT_SUPPORTED'].includes(code(error)) && attempt === 0 && !operation.recovery) {
          return { status: 'admission_denied', error: code(error), settled: true, charged: 0 };
        }
        // A failed transport can hide an accepted paid call. Reuse its key.
      }
    }
    return null;
  }

  async function persist(task, epoch) {
    if (epoch !== runtime.epoch) throw new Error('Conversation changed');
    task.commands = runtime.rows.filter((command) => command.g > task.startG);
    task.carry = [...runtime.carry, ...runtime.rows].filter((command) => command.g <= task.startG && command.g > runtime.sentThrough);
    task.sentThrough = runtime.sentThrough;
    task.replayBaseline = runtime.base;
    await saves.writePending(task);
  }

  async function contextStep(task, step, item, offset, epoch) {
    const signal = controller.signal;
    for (let attempt = task.inFlight?.attempt ?? task.attempt ?? 0; attempt <= Math.min(2, Math.max(0, step.repair ?? 1)); attempt++) {
      let operation = task.inFlight;
      if (operation?.channel === 'context') {
        operation = { ...operation, recovery: true };
      } else {
        if (signal.aborted) return 'stopped';
        const variables = await vars(step, item.input, task.repairError, true);
        let allowance;
        try {
          allowance = await sdk.context.quote(step.context, clone(variables), item.instance === undefined ? undefined : { instance: item.instance });
        } catch (error) {
          note(task, row(task, offset, 'stopped', 0, true, code(error)));
          return 'blocked';
        }
        if (!Number.isSafeInteger(allowance.maxCharge) || allowance.maxCharge < 0 ||
            allowance.maxCharge > task.maxCharge - task.spent) {
          note(task, row(task, offset, 'stopped', 0, true, 'budget_exceeded'));
          return 'blocked';
        }
        operation = {
          channel: 'context', context: step.context, attempt, vars: variables, batch: task.batch,
          key: key(task, offset, attempt),
          ...(step.tool ? { tool: step.tool } : {}),
          ...(item.instance === undefined ? {} : { instance: item.instance }),
        };
        task.inFlight = operation;
        await persist(task, epoch);
      }

      const response = await invokeContext(operation, signal);
      if (epoch !== runtime.epoch) throw new Error('Conversation changed');
      if (!response) return 'unknown';
      if (response.status !== 'admission_denied') {
        const confirmed = await saves.capture();
        if (epoch !== runtime.epoch) throw new Error('Conversation changed');
        if (!saves.positionMatches(task.position, confirmed)) return 'unknown';
        if (response.callId && !confirmed.contexts.some((scope) => (scope.source ?? 'card') === 'card' &&
          scope.context === operation.context && (scope.instance ?? '') === (operation.instance ?? '') &&
          scope.entries.some((entry) => entry.callId === response.callId))) return 'unknown';
        task.position = confirmed.position;
      }
      task.inFlight = null;
      task.spent += response.charged;
      if (response.status === 'admission_denied') {
        note(task, row(task, offset, 'stopped', 0, true, response.error));
        return 'blocked';
      }
      if (Number.isSafeInteger(operation.vars.hg?.through)) {
        runtime.sentThrough = Math.max(runtime.sentThrough, operation.vars.hg.through);
      }
      if (response.status === 'complete') {
        const applied = adoptModel(step, response);
        if (applied.ok) {
          note(task, row(task, offset, 'applied', response.charged, true));
          return 'done';
        }
        task.repairError = applied.error;
        task.attempt = attempt + 1;
        if (attempt < Math.min(2, Math.max(0, step.repair ?? 1)) && !signal.aborted) {
          note(task, row(task, offset, 'failed', response.charged, true, applied.error));
          await persist(task, epoch);
          continue;
        }
      } else if (!modelFailures.has(response.status)) {
        task.inFlight = operation;
        task.spent -= response.charged;
        return 'unknown';
      }
      const applied = fallback(step, item);
      note(task, row(task, offset, applied?.ok ? 'fallback' : 'failed', response.charged, true,
        applied?.error ?? task.repairError ?? response.status));
      return 'done';
    }
    return 'stopped';
  }

  async function mainStep(task, step, item, offset, epoch) {
    if (task.inFlight?.channel === 'main') return 'unknown';
    if (controller.signal.aborted) return 'stopped';
    const before = await readHistory(sdk, true).catch(() => null);
    const text = step.text?.(clone(runtime.machine.state), clone(item.input));
    if (typeof text !== 'string' || !text.trim()) {
      note(task, row(task, offset, 'failed', 0, true, 'invalid_main_text'));
      return 'blocked';
    }
    task.inFlight = { channel: 'main', historyRevision: before?.revision ?? null };
    await persist(task, epoch);
    try {
      const options = { batch: task.batch, ...(step.tool ? { tool: step.tool } : {}) };
      await metered(() => sdk.message.send(text, options), controller.signal);
    } catch (error) {
      const after = await readHistory(sdk, true).catch(() => null);
      if (before && after?.conversationKey === before.conversationKey && after.revision === before.revision &&
          sdk.generation?.get().phase === 'idle' && deniedBeforeSend.has(code(error))) {
        task.inFlight = null;
        unsent = { item: clone(item), epoch };
        note(task, row(task, offset, 'failed', 0, true, 'main_not_sent'));
        return 'blocked';
      }
    }
    // message.send resolves to void. A new history row cannot be correlated
    // to this call, even when it is the only new message in our current view.
    return 'unknown';
  }

  async function finish(task, epoch) {
    if (task.batch) {
      try { await sdk.batch.close(task.batch); } catch { /* each usable context terminal is already settled */ }
    }
    if (runtime.epoch === epoch) {
      // Retain a durable snapshot after a turn before removing its journal.
      const saved = await saves.checkpoint(undefined, { execution: task.execution, turn: task.turn });
      if (saved.ok && runtime.epoch === epoch) await saves.clearPending();
    }
    const result = resultOf(task);
    emit('turn:done', { result });
    return result;
  }

  function unresolvedResult(task) {
    const provisional = row(task, task.offset, 'unknown', null, null, 'confirmation_unavailable');
    emit('turn:needs-attention', { ...provisional });
    return resultOf({ ...task, rows: [...task.rows, provisional] });
  }

  async function advance(task, epoch) {
    if (task.cancelledPending) {
      runtime.machine.turn = task.turn;
      return unresolvedResult(task);
    }
    if (!task.batch) {
      if (task.offset === 0 && !task.inFlight) {
        const opened = await sdk.batch.open({ maxCharge: task.maxCharge, idempotencyKey: key(task, 'batch', 0) });
        task.batch = opened.batchId;
        await persist(task, epoch);
      } else {
        throw new Error('Pending turn has no batch');
      }
    }
    runtime.machine.turn = task.turn;
    while (!task.stopReason && task.offset < task.steps.length && !controller.signal.aborted) {
      if (epoch !== runtime.epoch) throw new Error('Conversation changed');
      const offset = task.offset;
      const item = task.steps[offset];
      const step = getStep(item.step);
      const status = step.channel === 'main' ? await mainStep(task, step, item, offset, epoch) :
        await contextStep(task, step, item, offset, epoch);
      if (epoch !== runtime.epoch) throw new Error('Conversation changed');
      if (status === 'unknown') {
        if (controller.signal.reason === USER_CANCEL) {
          task.cancelledPending = true;
          await persist(task, epoch);
        }
        return unresolvedResult(task);
      }
      if (status === 'stopped') {
        note(task, row(task, offset, 'stopped', 0, true, 'cancelled'));
      }
      task.offset++;
      task.repairError = null;
      task.attempt = 0;
      if (status !== 'done') task.stopReason = controller.signal.aborted ? 'cancelled' : 'previous_step_stopped';
      await persist(task, epoch);
    }
    task.stopReason ??= controller.signal.aborted ? 'cancelled' : null;
    for (let offset = task.offset; offset < task.steps.length; offset++) {
      note(task, row(task, offset, 'stopped', 0, true, task.stopReason ?? 'previous_step_stopped'));
    }
    task.offset = task.steps.length;
    await persist(task, epoch);
    return finish(task, epoch);
  }

  async function exclusive(operation) {
    if (runtime.busy) throw new Error('A turn is already running');
    runtime.busy = true;
    controller = new AbortController();
    try {
      return await operation(runtime.epoch);
    } finally {
      controller = undefined;
      runtime.busy = false;
      runtime.afterTurn?.();
    }
  }

  async function run(quote, { maxCharge }) {
    const agreed = proposed;
    if (!agreed || canonical(quote) !== canonical(agreed.quote) || agreed.revision !== runtime.revision ||
        agreed.epoch !== runtime.epoch || (agreed.quote.expiresAt && Date.parse(agreed.quote.expiresAt) <= Date.now())) {
      throw new Error('Turn quote is stale');
    }
    if (!Number.isSafeInteger(maxCharge) || maxCharge < 1 || !agreed.quote.steps.every((step) => step.ok)) {
      throw new Error('Turn requires an accepted quote and positive charge limit');
    }
    proposed = undefined;
    unsent = undefined;
    return exclusive(async (epoch) => {
      if (!runtime.capabilities().saves) {
        emit('capability:missing', { capability: 'saves' });
        throw new Error('A paid turn requires durable pending storage');
      }
      const unresolved = saves.pending();
      if (unresolved) {
        const now = await saves.capture();
        if (saves.positionMatches(unresolved.position, now)) throw new Error('Resume the unfinished turn first');
        if (!now) throw new Error('Cannot verify the previous turn position');
        await saves.clearPending();
      }
      const start = await saves.checkpoint();
      if (!start.ok || epoch !== runtime.epoch) throw new Error('Cannot store pending turn baseline');
      const task = {
        version: 1, game: def.id, execution: runtime.execution, turn: runtime.machine.turn + 1,
        position: start.record.position, slot: start.entry.slot, startG: runtime.machine.g,
        steps: agreed.steps, maxCharge, spent: 0, batch: null, offset: 0, attempt: 0,
        inFlight: null, rows: [], repairError: null, stopReason: null,
      };
      await persist(task, epoch);
      return advance(task, epoch);
    });
  }

  async function resume() {
    if (!runtime.capabilities().saves) return null;
    const saved = saves.pending();
    if (!saved) return null;
    return exclusive(async (epoch) => {
      const task = clone(saved);
      const now = await saves.capture();
      if (!now) return null;
      if (!saves.positionMatches(task.position, now)) {
        await saves.clearPending();
        return null;
      }
      if (task.version !== 1 || task.game !== def.id ||
          task.steps.some((item) => getStep(item.step)?.version !== item.version)) {
        const failed = { step: task.steps[task.offset]?.step ?? 'turn', status: 'failed', charged: null,
          settled: null, error: 'step_version_changed' };
        if (task.batch) {
          try { await sdk.batch.close(task.batch); } catch { /* no new invocation is needed */ }
        }
        if (epoch !== runtime.epoch) return null;
        await saves.clearPending();
        emit('turn:step', failed);
        return { rows: [failed], charged: null };
      }
      if (epoch !== runtime.epoch) return null;
      if (task.offset === task.steps.length && await saves.completed(task, now, epoch)) {
        await saves.clearPending();
        return resultOf(task);
      }
      if (!await saves.pendingBase(task, now, epoch)) return null;
      return advance(task, epoch);
    });
  }

  async function cancel({ discardPending = true } = {}) {
    if (controller) {
      controller.abort(discardPending ? USER_CANCEL : undefined);
      return;
    }
    if (!discardPending || !runtime.capabilities().saves) return;
    const saved = saves.pending();
    if (!saved) return;
    await exclusive(async (epoch) => {
      const task = clone(saved);
      const now = await saves.capture();
      if (!saves.positionMatches(task.position, now) || !await saves.pendingBase(task, now, epoch)) return;
      if (task.inFlight) {
        note(task, row(task, task.offset, 'unknown', null, null, 'confirmation_unavailable'));
        task.offset++;
      }
      for (; task.offset < task.steps.length; task.offset++) {
        note(task, row(task, task.offset, 'stopped', 0, true, 'cancelled'));
      }
      task.inFlight = null;
      await persist(task, epoch);
      await finish(task, epoch);
    });
  }

  async function call(stepName, input, options = {}) {
    const step = getStep(stepName);
    if (!step || step.channel !== 'context' || !options.batch || runtime.busy || !runtime.routeReady) {
      throw new Error('A direct context step requires a confirmed batch');
    }
    return exclusive(async (epoch) => {
      if (requiredCapability(step)) throw new Error('Missing step capability');
      const variables = await vars(step, input ?? null, null, true);
      const response = await invokeContext({
        context: step.context, vars: variables, batch: options.batch, tool: step.tool,
        instance: options.instance, key: ['hg', def.id, runtime.execution, executionId()].join(':'),
      }, options.signal);
      if (epoch !== runtime.epoch || !response) return { step: stepName, status: 'unknown', charged: null, settled: null };
      if (response.status !== 'admission_denied' && Number.isSafeInteger(variables.hg?.through)) {
        runtime.sentThrough = variables.hg.through;
      }
      const applied = response.status === 'complete' && adoptModel(step, response);
      return { step: stepName, status: applied?.ok ? 'applied' : 'failed', charged: response.charged, settled: true };
    });
  }

  async function narrate(id, variables, options = {}) {
    return exclusive(async (epoch) => {
      if (!runtime.routeReady) throw new Error('Restore or start a new game first');
      if (!runtime.capabilities().contexts) throw new Error('Missing contexts capability');
      const packet = await saves.packet(true);
      const idempotencyKey = ['hg', def.id, runtime.execution, executionId()].join(':');
      const args = clone({ ...variables, hg: packet });
      const response = await metered(() => sdk.context.run(id, args, {
        idempotencyKey, onDelta: options.onDelta, signal: controller.signal,
      }), controller.signal);
      if (epoch !== runtime.epoch) throw new Error('Conversation changed');
      if (response.settled && Number.isSafeInteger(packet.through)) runtime.sentThrough = packet.through;
      return { text: response.settled ? response.text : '', charged: response.charged, settled: response.settled };
    });
  }

  async function retryQuote() {
    if (!unsent || unsent.epoch !== runtime.epoch) throw new Error('No step was confirmed as unsent');
    return plan([unsent.item]);
  }

  return { turn: { plan, run, resume, cancel, retryQuote }, ai: { call, narrate } };
}
