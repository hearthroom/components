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

// The barrier handles rewinds and checks for fork history. A different chat's
// keys alone say nothing about this one. If even the chat is unavailable,
// keep existing saves behind an explicit choice until the player can retry.
export async function needsRestoreChoice(game, sdk) {
  if (await game.save.restore() || needsReload(game)) return false;
  if (!game.capabilities.saves || !sdk.save.keys().length) return false;
  try {
    const page = await sdk.history.list({ limit: 1, content: false });
    return !page.conversationKey;
  } catch {
    return true;
  }
}
