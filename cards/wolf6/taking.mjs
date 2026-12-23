// Following the turn component from the outside: whether it is finding out how an earlier step
// ended, and since when a seat has been waited for.

/**
 * A check is the run that follows 'needs_reconcile', whether the player pressed for it or the
 * component began it by itself, or the run that follows the player's press on a kept failure. The
 * component reports how it ended before it asks the seats that come after, so those are not part of it.
 */
export function createTaking() {
  let was = '', on = false, checked = false, asked = false;
  const failed = (status) => !['ready', 'running'].includes(status);
  return {
    get on() { return on; },
    /** The check came back and the step had not gone through. */
    get checked() { return checked; },
    see(status) {
      if (status === 'running') { if (was !== 'running') { on = was === 'needs_reconcile' || asked; asked = false; checked = false; } }
      else { if (on) checked = failed(status); else if (status === 'ready') checked = false; on = false; }
      was = status;
    },
    /** The player pressed for a check. */
    press() { asked = true; },
    /** The press is done; it may have needed no call. */
    pressed(status) { if (asked) checked = failed(status); asked = false; },
  };
}

/** A seat's wait counts from the moment it was asked: until then the start moves along with the clock. */
export const sinceSent = (watch, key, clock, asking) => (key !== watch.key || !asking ? { key, since: clock } : watch);
