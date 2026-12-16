const hardQuoteRefusals = new Set([
  'INSUFFICIENT',
  'PAUSED',
  'RATE_LIMITED',
  'MODEL_UNSUPPORTED',
  'CHARGE_LIMIT',
  'capability_missing',
]);

export async function offer(game, action) {
  const steps = [{ step: 'declare', input: action }];
  let quote = null;
  try {
    quote = await game.turn.plan(steps);
  } catch (error) {
    if (error?.code && hardQuoteRefusals.has(error.code)) throw error;
    let used = false;
    const valid = (text) => !used && text === action;
    return {
      expected: null,
      max: null,
      expires: null,
      valid,
      run(text) {
        if (!valid(text)) throw new Error('Quote changed');
        used = true;
        return game.turn.run(steps);
      },
    };
  }
  const step = quote?.steps?.[0];
  if (step && !step.ok && step.code && hardQuoteRefusals.has(step.code)) {
    throw Object.assign(new Error('Quote unavailable'), {
      code: step.code,
      retryAfter: step.retryAfter,
    });
  }
  const max = quote?.maxCharge;
  const hasCap =
    quote?.steps?.length === 1 &&
    Boolean(step?.ok) &&
    Number.isSafeInteger(max) &&
    max >= 1;
  let used = false;
  const valid = (text) =>
    !used &&
    text === action &&
    (!hasCap || !quote.expiresAt || Date.parse(quote.expiresAt) > Date.now());
  return {
    expected: hasCap ? quote.expectedCharge : null,
    max: hasCap ? max : null,
    expires: hasCap ? quote.expiresAt : null,
    valid,
    run(text) {
      if (!valid(text)) throw new Error('Quote changed');
      used = true;
      return hasCap ? game.turn.run(quote, { maxCharge: max }) : game.turn.run(quote);
    },
  };
}

// A navigation or restore can happen after the original attention event.
// Only a fresh game instance can use the newer save.
export const needsReload = (game) => Boolean(game.locked);

export async function observeTurn(game, operation) {
  const result = await operation();
  // A failed batch close can leave the old journal in place without throwing.
  return { result, locked: game.locked, pending: Boolean(game.turn.pending()) };
}

// The core owns admission, replay and the original idempotency key.
export async function recover(game, { manual = false } = {}) {
  if (needsReload(game) || !game.turn.pending()) return null;
  const result = manual ? await game.turn.resume({ manual: true }) : await game.turn.resume();
  if (!result && game.turn.pending()) throw new Error('Cannot verify the previous turn position');
  return result;
}

// Starting a new session invalidates an outstanding history check.
export async function openBoard(game, barrier, current) {
  const restored = await game.save.restore();
  await barrier.whenPlayable();
  if (restored || !current() || needsReload(game) || barrier.restoreOffered) return;
  if (!game.save.startNew() && !needsReload(game)) barrier.offerRestore();
}
