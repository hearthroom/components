# Game barriers and return entry

Cover the moments a game card should not handle alone. One call gives the card these screens:
- a notice when this site cannot play it;
- a dialog when a main-chat step did not finish;
- an offer to restore progress from the chat history;
- a **Back to game** entry above the composer after the player leaves the stage (the screen where the game fills the page);
- a button back to the chat, since the full stage covers the site's own back button.

Every screen is in zh-Hant, zh-Hans, en, ja and ko, and takes its colours from the
chat page's theme.

## When to use it

Use it in every game card built on `official/game-core` that opens the full stage:
the stage covers the site's back button, and without it the player has no way back
to the chat. It handles these cases:

- The site lacks something the game needs, such as model calls (contexts).
- A turn's main-chat message failed or its result is unknown.
- The player rewound, forked or switched chats, and this chat has no save.
- The player closed the stage and wants to continue.

## Install

```sh
hearthroom component add official/game-barrier --dir my-game
hearthroom media manifest my-game
```

This also installs `official/game-core`. Give `dist/index.mjs` a short key, such
as `barrier`, in the asset manifest.

## Minimal example

```js
const { createBarrier } = await import(url('barrier'));

const barrier = createBarrier({
  sdk, game, root,                          // root: your positioned element inside the stage
  mount: () => adapter.mount(host, game),   // called again when the player comes back
  unmount: () => adapter.unmount(),
  onNewGame: () => startNewGame(),          // enables restore from the chat history
});
header.prepend(barrier.closeButton({ onClose: saveDraft }));

await game.save.restore();
await barrier.whenPlayable();               // waits while the site cannot play
await adapter.mount(host, game);
barrier.mounted();
```

Create the barrier before `game.save.restore()` and `game.turn.resume()`. A reload
can find a main-chat step still in flight.

## Interface

`createBarrier(options)` options:

| Option | Meaning |
|---|---|
| `sdk`, `game`, `root` | the sandbox sdk, the game, and your element inside the stage. Panels cover `root` |
| `mount()`, `unmount()` | put your engine on screen and take it off |
| `onNewGame()` | optional. Starts a new game in this chat. Return `false` if the core refused the start |
| `onRetry()` | optional. Adds **Try again** after a main-chat step that was not sent |
| `needs` | capabilities the game needs (default `['contexts']`; `[]` for a main-chat-only card) |
| `canRestore()` | optional card-level lock: return false to hold back the restore offer |
| `onStripChange(height)` | called when the restore strip at the top shows or goes |
| `text` | override any key of the exported `BARRIER_TEXT` |

The returned barrier:

| Member | What it does |
|---|---|
| `whenPlayable()` | resolves once the site can play the card |
| `mounted()` | tells the barrier your engine is on screen |
| `closeButton({ className, onClose })` | returns a button back to the chat. It runs `onClose`, closes the stage and puts the engine away |
| `offerRestore()` / `offerHistoryRestore()` | show the restore dialog or strip by hand |
| `blocked`, `restoreOffered` | the current state |

What the player sees:
- **A** (the site cannot play): a full panel with a button back to the chat.
- **B** (a main-chat step did not finish): a dialog with **Back to game**, plus
  **Try again** when the step was not sent.
- **R** (no save for this chat): **Restore from chat history** or **Start a new run**.
- **Strip**: a quiet bar at the top when earlier progress may be in the history.
- **Return entry**: **Back to game** above the composer after the stage closes.

Every full panel also has the back-to-chat button in its top-left corner. While one
is up, your own close button is hidden.

## Limits

- `root` must be positioned (`relative` or `absolute`).
- Context steps never raise a barrier. Show their result in your own status line,
  and call a step free only when it settled at zero.
- With `onNewGame`, the barrier owns the restore offer. Do not show your own "no save"
  panel, and do not restore from the history on an automatic path.
- For a game the core has locked (`newer_progress`, `progress_unverified`), the
  barrier withdraws its restore offers. The card shows the reload line, as text
  only, with no reload button.
- To place the strip below your header, set `--hr-game-strip-top` on `root`.
- Calling `sdk.stage.close()` yourself does not send `stage:close`. Use
  `closeButton`, which runs the same cleanup.
- The barrier adds one global stylesheet, `#hr-game-barrier-css`, to `document.head`.
