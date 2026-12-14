import { trpg } from './game.mjs';
export async function offer(game, action) {
  const quote = await game.turn.plan([{ step: 'declare', input: action }]);
  if (
    quote.steps.length !== 1 ||
    !quote.steps[0].ok ||
    !Number.isSafeInteger(quote.maxCharge) ||
    quote.maxCharge < 1
  )
    throw new Error('Quote unavailable');
  let used = false;
  const valid = (text) =>
    !used && text === action && (!quote.expiresAt || Date.parse(quote.expiresAt) > Date.now());
  return {
    expected: quote.expectedCharge,
    max: quote.maxCharge,
    expires: quote.expiresAt,
    valid,
    run(text) {
      if (!valid(text)) throw new Error('Quote changed');
      used = true;
      return game.turn.run(quote, { maxCharge: quote.maxCharge });
    },
  };
}

// A pending step before batch admission is not permission to try charging
// again on reload. Discard it through the core, without opening a new batch.
// With one context and no repair, a recorded in-flight call can only reconcile
// its existing key. Never initiate an unsubmitted step from a saved plan.
export async function recover(game, sdk) {
  if (!game.capabilities.saves) return null;
  const pending = sdk.save.get('hg-pending');
  if (!pending || pending.game !== trpg.id) return null;
  if (!pending.batch || (!pending.inFlight && pending.offset === 0)) {
    await game.turn.cancel();
    return { rows: [{ status: 'stopped', settled: true }], charged: 0 };
  }
  return game.turn.resume();
}
