# official/game-barrier

Player barriers and the "Back to game" entry for game cards. One call wires them to
the game core and the sandbox sdk; the card keeps its own HUD and status line.

## Use

```js
const { createBarrier } = await import(url('barrier'));
const barrier = createBarrier({
  sdk, game, root,                       // root: the card's element inside the stage
  mount: () => adapter.mount(host, game), // called again when the player comes back
  unmount: () => adapter.unmount(),
  onRetry: async () => {                  // optional; enables "Try again" on B1
    const quote = await game.turn.retryQuote();
    if (await confirmCost(quote)) await game.turn.run(quote, { maxCharge: quote.maxCharge });
  },
  onNewGame: () => startNewGame(),        // optional; enables R (restore from chat history)
  needs: ['contexts'],                    // default; pass [] for a main-chat-only card
});
await barrier.whenPlayable();             // waits while A is showing
await game.save.restore();
await adapter.mount(host, game);
barrier.mounted();
```

- Create the barrier before `game.save.restore()` and `game.turn.resume()`: a reload
  with a main-chat step in flight raises B2 during boot.
- `root` must be positioned (`position: relative` or absolute); panels cover it. The
  barrier makes it focusable if it is not.
- The host can switch a capability on or off while the page is open, so the barrier
  reads `needs` again every two seconds. When one is lost after `mounted()`, it
  unmounts the engine under A; when it comes back, A goes away and the engine is
  mounted again (or the return entry shown if the stage is closed).
- `onRetry` must resolve when the player cancels the cost prompt. A throw shows B2.
- `mount` takes no arguments; close over your own host element.
- With `onNewGame`, the barrier answers `save:missing` after `mounted()` with R. Remove
  your own "no save" panel and do not call `game.save.restore(undefined, { manual: true })`
  or `game.turn.cancel()` from any automatic path; R reads the chat history only when the
  player presses it. The first load of a new chat has no save on purpose, so R does not
  appear before `mounted()`. If your card knows a save should exist before its first
  mount, call `barrier.offerRestore()`.
- R belongs to the chat it was shown in: switching chats takes it away (the core then
  reads the next chat and says `save:missing` again if that chat has none), and a restore
  still running from the previous chat never changes the next chat's screen. If the site
  panel (A) covers R, R comes back once the card is playable again.
- R closes by itself when any restore lands (`state:change` with `reason: 'restore'`,
  for example the player went back to a chat that has a save). It never shows while
  `game.locked` is set, or when your optional `canRestore()` returns false (use it for
  a card-level lock the core does not know about).
- The barrier reads `save:missing` itself; cards do not inspect it:
  - `localSlotMismatch: true` (a save is here but no longer matches this place, as
    after a rewind or a reopen after one): R, also on the first load. Do not start a
    new game on the first load in this case.
  - no save here: the barrier asks `game.save.historyAvailable()` (read-only). After
    the first mount: earlier progress → `onNewGame()` plus a quiet strip above the
    composer ("Restore from chat history"); none → `onNewGame()` only; unknown → R. On
    the first load the card starts its own game and the barrier only adds the strip.
  - The strip yields to the return entry, follows the same locks as R, and goes away
    on a landed restore, a chat switch or the player's first command. A failed restore
    shows a muted one-line notice for about four seconds.
  - `barrier.offerHistoryRestore()` shows the strip by hand.
- `newer_progress` and `progress_unverified` locks take R and the strip away at once,
  also when a manual restore ends in one; the card shows its reload line.
- R belongs to the chat it was shown in: switching chats takes it away (the core then
  reads the next chat and says `save:missing` again if that chat has none), and a restore
  still running from the previous chat never changes the next chat's screen. If the site
  panel (A) covers R, R comes back once the card is playable again.
- R closes by itself when any restore lands (`state:change` with `reason: 'restore'`,
  for example the player went back to a chat that has a save). It never shows while
  `game.locked` is set, or when your optional `canRestore()` returns false (use it for
  a card-level lock the core does not know about).
- `barrier.offerHistoryRestore()` shows a quiet strip above the composer (hint + "Restore
  from chat history") for a forked chat whose history has earlier progress but no save
  here; start the game as new anyway. The strip yields to the return entry, follows the
  same locks as R, and goes away on a landed restore, a chat switch, or the first
  `state:change` with `reason: 'command'` and `source: 'player'` (the core does not send
  `source` yet; until it does, the strip stays until restore or chat switch). A failed
  restore shows a polite one-line notice for about four seconds. The core signal that
  should trigger it is still being defined; call it by hand until then.
- `onNewGame` starts a new game in this chat (for example `game.save.startNew()` and
  your start command). It does not delete the chat.

## What it shows

| Case | When | Shows |
|---|---|---|
| A | a capability in `needs` is missing at creation, or `capability:missing` names it | Full panel, `role="alert"`, no buttons. The host's back button is the way out. |
| B1 | `turn:step` on `channel: 'main'` with `delivery: 'not_sent'`, shown after `turn:done` | Dialog: not charged, Agent hint, Try again (when `onRetry`), Back to game |
| B2 | `turn:needs-attention` on `channel: 'main'`, or a retry that throws | Dialog: check chat history for the charge, Agent hint, Back to game |
| Newer progress | `turn:needs-attention` with `error: 'newer_progress'`, any channel | Nothing; the barrier leaves it to the card. Another page went further in this game and this one stopped, so the card shows the finalised line (zh-Hant「已有較新的遊戲進度，請重新整理網頁，或離開後再進入這張卡片。」, en "There's newer game progress. Reload the page, or leave and reopen this card.") and disables anything that would start or overwrite the game while `game.locked === 'newer_progress'` (it stays set across chat switches, back and restore until a fresh page). Show text only: no reload button, no `location.reload()` and no `save.restore()` in the card. Inside the sandbox frame a frame reload waits on the host and a restore reads the old cache; the player reloads the browser page or leaves the card and comes back. |
| R | `save:missing` after `mounted()` when `onNewGame` is given, or `barrier.offerRestore()` | Dialog: no save for this chat, restoring costs nothing; Restore from chat history (calls `game.save.restore(undefined, { manual: true })`, busy while reading, closes on success) and Start a new run. On failure only Start a new run is left, as the primary. No close button, no Escape. |
| Return | `stage:close` after `mounted()` | Bar above `[data-chat="composer"]`; reopens the stage and calls `mount` |

Context steps never raise a barrier. Show their outcome in the card's own status
line: only a settled zero charge may be called free.

Escape closes B1 and B2. A cannot be closed. Focus moves to the primary button of a
dialog, to the A panel, and to the return button after the stage closes.

## Language and colour

The copy is the signed wording in zh-Hant, zh-Hans, en, ja and ko, chosen from
`sdk.user.get().locale` with the sandbox shell's mapping. `text` overrides keys of
`BARRIER_TEXT`. Colours read the shell's `--chat-*` and `--chat-modal-*` variables;
the only fixed colours are the primary button label (`#17171c`, no on-accent
variable exists) and the red dot on the return failure line (`#e5484d`, no warning
variable exists).

Global CSS is injected once into `document.head` as `#hr-game-barrier-css`, because
the shell prefixes card `<style>` rules for the message layer.
