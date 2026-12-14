import { runDoor, resumeDoor } from './paid.mjs';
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
    render({ status: 'waiting' });
    const enqueue = () => {
      tail = tail.then(async () => {
        if (id !== revision || game.state.phase !== 'door') return;
        try {
          const quote = await game.turn.plan([
            { step: final ? 'report' : 'design', input: { locale, next: text } },
          ]);
          if (id !== revision) return;
          if (quote.steps[0]?.code === 'INSUFFICIENT') {
            render({ status: 'insufficient' });
            return;
          }
          // plan() prices the first attempt. The core requotes one repair against
          // the same player-confirmed cap, keeping the original quote intact.
          const maxCharge = quote.maxCharge * 2;
          const remaining = Date.parse(quote.expiresAt) - Date.now();
          if (
            !quote.steps[0]?.ok ||
            !Number.isSafeInteger(quote.maxCharge) ||
            quote.maxCharge < 1 ||
            !Number.isSafeInteger(maxCharge) ||
            !Number.isSafeInteger(quote.expectedCharge) ||
            quote.expectedCharge < 0 ||
            quote.expectedCharge > quote.maxCharge ||
            !(remaining > 0)
          )
            throw Error('Estimate unavailable');
          current = { quote, maxCharge };
          timer = setTimeout(() => edit(text), Math.min(remaining, 2147483647));
          render({ status: 'ready', quote: { ...quote, maxCharge } });
        } catch {
          if (id === revision) render({ status: 'error' });
        }
      });
    };
    if (immediate) enqueue();
    else timer = setTimeout(enqueue, 850);
  }
  async function accept() {
    if (!current || running || game.state.phase !== 'door') return;
    if (Date.parse(current.quote.expiresAt) <= Date.now()) {
      edit(text);
      return;
    }
    const { quote, maxCharge } = current;
    close();
    running = true;
    render({ status: 'running' });
    let result;
    try {
      result = await runDoor(game, sdk, quote, text, maxCharge);
    } catch {
      result = null;
    } finally {
      running = false;
    }
    finish(result);
  }
  async function reconcile() {
    if (running) return;
    close();
    running = true;
    render({ status: 'reconciling' });
    let result;
    try {
      result = await resumeDoor(game);
    } catch {
      result = null;
    } finally {
      running = false;
    }
    finish(result);
  }
  return {
    reconcile,
    edit,
    close,
    accept,
    get running() {
      return running;
    },
  };
}
