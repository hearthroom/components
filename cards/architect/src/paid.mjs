import { architect } from './game.mjs';

// Compatibility with the original v1 journal. The core persists before opening
// the batch. After a refusal or interruption there is no confirmed batch to
// resume. Use the core cancellation path so it checks the conversation/epoch.
function unopened(sdk) {
  const entry = sdk?.save?.get('hg-pending');
  return (
    entry?.game === architect.id &&
    entry.version === 1 &&
    entry.batch === null &&
    entry.offset === 0 &&
    !entry.inFlight
  );
}
async function discard(game, sdk) {
  await game.turn.cancel();
  if (unopened(sdk)) throw Error('Could not clear the unopened batch');
  return { refused: true };
}
export async function runDoor(game, sdk, quote) {
  try {
    return await game.turn.run(quote, { maxCharge: quote.maxCharge });
  } catch (error) {
    if (unopened(sdk)) return discard(game, sdk);
    throw error;
  }
}
export async function resumeDoor(game, sdk) {
  if (unopened(sdk)) return discard(game, sdk);
  return game.turn.resume();
}
