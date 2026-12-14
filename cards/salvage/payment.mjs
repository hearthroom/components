// The core retains only its last plan. Serialize refreshes so an older HTTP
// response cannot replace an already displayed quote inside the core.
export function cashier(turn) {
  let revision = 0,
    active = null,
    planning = null;
  const invalidate = () => {
    revision++;
    active = null;
  };
  return {
    invalidate,
    async price(input) {
      invalidate();
      const ticket = revision;
      if (planning) await planning.catch(() => {});
      if (ticket !== revision) return null;
      planning = turn.plan([{ step: 'question', input }]);
      const q = await planning;
      if (ticket !== revision) return null;
      if (q.steps.length !== 1 || !q.steps[0].ok || !Number.isSafeInteger(q.maxCharge) || q.maxCharge < 1)
        throw Error('No usable quote');
      active = q;
      return q;
    },
    buy(quote) {
      if (!active || quote !== active) throw Error('Quote no longer valid');
      invalidate();
      return turn.run(quote, { maxCharge: quote.maxCharge });
    },
  };
}
