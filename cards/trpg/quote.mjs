export async function offer(game, action) {
  const quote = await game.turn.plan([{ step: 'declare', input: action }]);
  const max = quote.maxCharge;
  if (
    quote.steps.length !== 1 ||
    !quote.steps[0].ok ||
    !Number.isSafeInteger(max) ||
    max < 1
  )
    throw Object.assign(new Error('Quote unavailable'), {
      code: quote.steps[0]?.code,
      retryAfter: quote.steps[0]?.retryAfter,
    });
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

// A navigation or restore can happen after the original attention event.
// Only a fresh game instance can use the newer save.
export const needsReload = (game) => game.locked === 'newer_progress';

export async function observeTurn(game, operation) {
  const result = await operation();
  // A failed batch close can leave the old journal in place without throwing.
  return { result, newerProgress: needsReload(game), pending: Boolean(game.turn.pending()) };
}

// The core owns admission, replay and the original idempotency key.
export async function recover(game, { manual = false } = {}) {
  if (needsReload(game) || !game.turn.pending()) return null;
  const result = manual ? await game.turn.resume({ manual: true }) : await game.turn.resume();
  if (!result && game.turn.pending()) throw new Error('Cannot verify the previous turn position');
  return result;
}

// Automatic turn saves can exist before the first named checkpoint.
// Only a brand-new store may silently open a fresh board on a restore miss.
export async function needsRestoreChoice(game, sdk) {
  if (await game.save.restore()) return false;
  return game.capabilities.saves && sdk.save.keys().length > 0;
}
