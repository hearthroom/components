import { runDoor, resumeDoor } from './paid.mjs';
export const isLimited = (code) => code === 'PAUSED' || code === 'RATE_LIMITED';
const hardQuoteRefusals = new Set(['INSUFFICIENT', 'MODEL_UNSUPPORTED', 'CHARGE_LIMIT', 'capability_missing']);
// Core stores one proposed quote. Serialize plans, even if the card has been
// closed and reopened while the platform was computing an older estimate.
export function doorQuotes(game, locale, render, finish, sdk) {
  let timer,
    revision = 0,
    current,
    tail = Promise.resolve(),
    text = '',
    running = false;
  function close() {
    revision++;
    clearTimeout(timer);
    current = undefined;
  }
  function edit(value, immediate = false) {
    if (running || game.state.phase !== 'door') return;
    close();
    text = value.trim();
    const id = revision,
      final = game.state.index === 3;
    if (!final && (!text || Array.from(text).length > 50)) {
      render({ status: 'empty' });
      return;
    }
    const stepSpec = [{ step: final ? 'report' : 'design', input: { locale, next: text } }];
    render({ status: 'waiting' });
    const enqueue = () => {
      tail = tail.then(async () => {
        if (id !== revision || game.state.phase !== 'door') return;
        try {
          const quote = await game.turn.plan(stepSpec);
          if (id !== revision) return;
          const step = quote.steps[0];
          if (isLimited(step?.code)) {
            render({ status: 'limited', retryAfter: step.retryAfter });
            return;
          }
          if (step?.code === 'INSUFFICIENT') {
            render({ status: 'insufficient' });
            return;
          }
          if (step?.code && hardQuoteRefusals.has(step.code)) {
            render({ status: 'error', code: step.code });
            return;
          }
          const remaining = quote.expiresAt ? Date.parse(quote.expiresAt) - Date.now() : 0;
          const usableQuote =
            Boolean(step?.ok) &&
            Number.isSafeInteger(quote.maxCharge) &&
            quote.maxCharge >= 1 &&
            Number.isSafeInteger(quote.expectedCharge) &&
            quote.expectedCharge >= 0 &&
            quote.expectedCharge <= quote.maxCharge &&
            remaining > 0;
          if (usableQuote) {
            current = { quote, steps: stepSpec };
            timer = setTimeout(() => edit(text), Math.min(remaining, 2147483647));
            render({ status: 'ready', quote });
          } else {
            // Missing or unusable quote must not block play: run directly and bill actual usage.
            current = { quote: null, plan: quote, steps: stepSpec };
            render({ status: 'ready', quote: null });
          }
        } catch {
          if (id === revision) {
            current = { quote: null, plan: null, steps: stepSpec };
            render({ status: 'ready', quote: null });
          }
        }
      });
    };
    if (immediate) enqueue();
    else timer = setTimeout(enqueue, 850);
  }
  async function accept() {
    if (!current || running || game.state.phase !== 'door') return;
    const picked = current;
    const validBatchQuote =
      picked.quote &&
      (!picked.quote.expiresAt || Date.parse(picked.quote.expiresAt) > Date.now());
    const target = validBatchQuote ? picked.quote : (picked.plan ?? picked.steps);
    close();
    running = true;
    render({ status: 'running' });
    let result;
    try {
      result = await runDoor(game, sdk, target, { unquoted: !validBatchQuote });
    } catch {
      result = null;
    } finally {
      running = false;
    }
    finish(result);
  }
  async function checkReceipt(manual) {
    if (running) return;
    close();
    running = true;
    render({ status: 'reconciling' });
    let result;
    try {
      result = await resumeDoor(game, { manual });
    } catch {
      result = null;
    } finally {
      running = false;
    }
    finish(result);
  }
  return {
    reconcile: () => checkReceipt(true),
    restore: () => checkReceipt(false),
    edit,
    close,
    accept,
    get running() {
      return running;
    },
  };
}
