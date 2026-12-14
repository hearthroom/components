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

// cancel() has no result row. Only its attention event can signal that the
// old page must stop using its save cache. Scope the listener to this operation.
export async function observeTurn(game, operation) {
  let newerProgress = false;
  const off = game.on('turn:needs-attention', (row) => {
    if (row.error === 'newer_progress') newerProgress = true;
  });
  try {
    const result = await operation();
    // A failed batch close can leave the old journal in place without throwing.
    return { result, newerProgress, pending: Boolean(game.turn.pending()) };
  } finally {
    off();
  }
}

// The core owns admission, replay and the original idempotency key.
export async function recover(game, { manual = false } = {}) {
  if (!game.turn.pending()) return null;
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
