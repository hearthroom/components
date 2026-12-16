import { runDoor, resumeDoor } from './paid.mjs';
export const isLimited = (code) => code === 'PAUSED' || code === 'RATE_LIMITED';

// Pressing the primary door action runs the step directly without a pre-turn quote.
export function doorQuotes(game, locale, render, finish, sdk) {
  let current,
    text = '',
    running = false;
  function close() {
    current = undefined;
  }
  function edit(value) {
    if (running || game.state.phase !== 'door') return;
    close();
    text = value.trim();
    const final = game.state.index === 3;
    if (!final && (!text || Array.from(text).length > 50)) {
      render({ status: 'empty' });
      return;
    }
    const steps = [{ step: final ? 'report' : 'design', input: { locale, next: text } }];
    current = { steps };
    render({ status: 'ready' });
  }
  async function accept() {
    if (!current || running || game.state.phase !== 'door') return;
    const { steps } = current;
    close();
    running = true;
    render({ status: 'running' });
    let result;
    try {
      result = await runDoor(game, sdk, steps, { unquoted: true });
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
