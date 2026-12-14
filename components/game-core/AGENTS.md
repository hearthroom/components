# Hearthroom game core

Import createGame and hashState from dist/index.mjs. TypeScript consumers can
use the shared game interface at ../../contracts/game.d.ts. Pass the existing
sandbox sdk and the asset manifest supplied by the card bootstrap.

- Make initial(seed) and command handlers deterministic. Use ctx.rng for random
  choices. Each apply receives a mutable draft of the JSON state. Keep
  recalculated values in derive(state). Read them via game.derived.
- Route moves through game.dispatch. Core validates the same schema for every
  source and emits each command event after it commits. The state:change event
  carries the command events or reason=restore when the adapter should rebuild.
- Await turn.plan and show the player's expected charge and limit. On explicit
  confirmation call turn.run with maxCharge. Keep result rows visible and allow
  turn.resume on page load when the previous run was interrupted. A paid turn
  needs a working save store and a verified conversation position.
- Use turn.pending() to read the local step and its not-sent, in-flight or
  finished state. It makes no network calls. Use turn.resume for recovery.
- Treat null charge as unknown. Context calls reconcile with the same key.
  During a live main-chat step, message:done triggers a history check for one
  new player message with the sent text and its one complete AI reply. Set
  mainReplyTimeoutMs on createGame to control the time spent waiting while
  generation is idle. Recovery uses the stored player message ID when known.
  When confirmation is unavailable, tell the player to check chat history.
  Require a fresh quote and confirmation before any paid step after a
  main-chat step.
- Use game.save.restore to load a checkpoint or reconstruct from context
  history. If save:missing fires after navigation, ask the player before calling
  game.save.startNew. The previous route stays locked while the new route is
  unverified. Bind archive and shared capabilities to a real SDK read. For shared, pass
  sharedProbeKey with an already declared key.
- The replay envelope in context vars is model-visible and counts toward input
  cost. Keep secrets, author-only information and private data out of command
  arguments. Only adopted commands are stored in this envelope. Replay stops
  at the last recoverable context record when no matching snapshot is present.
- Use game.assets.url for URL-based loaders and game.assets.preload for required
  groups. An adapter that decodes audio should pass await game.assets.audioBytes(key)
  to decodeAudioData. This shares the preload download and works before audio
  playback is unlocked. Report decode failures through the adapter and call
  game.assets.releaseAudio(key) once the adapter is done with the compressed
  download. Resume the audio context from the player’s gesture.
  The browser bundle is self-contained. It does not load code from external
  package CDNs.

## Feedback events

The adapter can subscribe to capability:missing and read capability. For main
chat, turn:step with delivery=not_sent has charged=0. Call turn.retryQuote to prepare a fresh quote with that unsent step's
original input and instance. Ask for confirmation before calling turn.run
again. The turn:needs-attention event with channel=main and delivery=unknown
has charged=null. Its error distinguishes send_failed from confirmation_timeout.
Show the history-based charge explanation for an unresolved main-chat step. Context uncertainty
uses channel=context and does not imply anything about Agent mode.
