import { alive } from './game.mjs';

export function recoveryAction(rows, locked) {
  if (locked === 'newer_progress' || rows.some((row) => row.error === 'newer_progress')) return 'reload';
  if (locked === 'progress_unverified' || rows.some((row) => row.error === 'progress_unverified')) return 'unverified';
  return rows.some((row) => row.status === 'unknown' || row.settled !== true || !Number.isFinite(row.charged))
    ? 'check'
    : null;
}

export async function planHearing(game, id, lie, locale = 'zh-Hant') {
  const s = game.state;
  if (
    id === 'table'
      ? s.phase !== 'table'
      : s.phase !== 'question' || !alive(s).includes(id) || !lie.trim() || lie.length > 80
  )
    throw new Error('Invalid hearing');
  return game.turn.plan([{ step: id, input: { lie, locale } }]);
}

// An interrupted turn belongs to the core. Resume with its original key and
// keep paid actions locked if the current conversation still needs recovery.
export function hearingSession(createGame, guild, sdk, options) {
  const game = createGame(guild, sdk, options);
  async function execute(quote, resumeOptions) {
    const plan = quote?.plan ?? quote;
    const hasCap = Boolean(quote && !quote.unquoted && Number.isSafeInteger(plan?.maxCharge) && plan.maxCharge >= 1);
    if (hasCap && plan.expiresAt && Date.parse(plan.expiresAt) <= Date.now())
      return { rows: [], refused: 'EXPIRED' };
    // Opening a batch reports the refusal before rejecting with the SDK error.
    let stopped;
    const off = game.on('turn:step', (row) => {
      if (row.status === 'stopped' && row.settled && row.charged === 0) stopped = row;
    });
    try {
      const result = await (quote
        ? (hasCap ? game.turn.run(plan, { maxCharge: plan.maxCharge }) : game.turn.run(plan))
        : game.turn.resume(resumeOptions));
      if (!result && game.turn.pending()) throw new Error('Unresolved turn');
      return result;
    } catch (error) {
      if (quote && stopped && stopped.error === error?.code && !game.turn.pending()) {
        // A rejected batch has no journal. Retain the free part of this night.
        await game.save.checkpoint().catch(() => {});
        if (stopped.error === 'INSUFFICIENT') return { rows: [], refused: 'INSUFFICIENT' };
        return { rows: [stopped], charged: 0 };
      }
      throw error;
    } finally {
      off();
    }
  }
  return { game, execute };
}
