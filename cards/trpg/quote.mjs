import { repairs } from './game.mjs';

export async function offer(game, action) {
  const quote = await game.turn.plan([{ step: 'declare', input: action }]);
  const max = quote.maxCharge * (1 + repairs);
  if (
    quote.steps.length !== 1 ||
    !quote.steps[0].ok ||
    !Number.isSafeInteger(quote.maxCharge) ||
    !Number.isSafeInteger(max) ||
    quote.maxCharge < 1
  )
    throw Object.assign(new Error('Quote unavailable'), { code: quote.steps[0]?.code });
  let used = false;
  const valid = (text) =>
    !used && text === action && (!quote.expiresAt || Date.parse(quote.expiresAt) > Date.now());
  return {
    expected: quote.expectedCharge,
    max,
    expires: quote.expiresAt,
    valid,
    run(text) {
      if (!valid(text)) throw new Error('Quote changed');
      used = true;
      return game.turn.run(quote, { maxCharge: max });
    },
  };
}

// The core owns admission, replay and the original idempotency key.
export async function recover(game) {
  if (!game.turn.pending()) return null;
  const result = await game.turn.resume();
  if (!result && game.turn.pending()) throw new Error('Cannot verify the previous turn position');
  return result;
}
