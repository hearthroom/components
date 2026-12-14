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

// Core journals the request before sending it. An in-flight entry can also
// mean that the provider declined and the terminal save failed. In neither
// case may a reload or status check send a context request.
export async function recover(game, sdk) {
  if (!game.capabilities.saves) return null;
  const pending = sdk.save.get('hg-pending');
  if (!pending || pending.game !== trpg.id) return null;
  if (pending.inFlight) return { rows: [{ status: 'unknown', settled: null }], charged: null };
  if (pending.offset === 1 && pending.steps?.length === 1 && pending.batch) return game.turn.resume();
  await game.turn.cancel();
  return { rows: [{ status: 'stopped', settled: true }], charged: 0 };
}
