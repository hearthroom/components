# Visual novel toolkit

Load the bundle from the card's asset manifest. The kit times and guards things;
your card parses the AI reply and draws every image and line itself.

    const { createSceneTable, createSceneDirector, createGallery } = await import(url('adv-kit'));

- Parse each reply into pages first: headers (day, place, time), scene keys and
  dialogue beats. Feed each page to director.step({ pre, b }, render); it waits
  for the transition before calling render.
- Backgrounds are looked up as place@time, then place. A missing key keeps the
  previous scene; pass fallbackFile to createSceneDirector for an unknown place.
- createCoverTransition is the only piece that adds DOM: a full-cover skip button.
  Inject transitionCss() once into document.head.
- Count a picture in the gallery only from createRewindHost's 'performed' event,
  so streaming or unfinished pages never unlock it. With an async store
  (sdk.save.set) recordPerformed returns a promise; await it.
- createMusicBinding needs a player object { unlock(), music(scene, mix), stop() }.
  official/adaptive-music has none of these; write a small adapter around SoundEngine.
- Save slots and rewind use sdk.archive (declare the archive capability). Archive
  writes are limited to 10 a minute, save count has a limit (LIMIT_REACHED), and
  outside a click the platform asks the player first: run archive actions from a
  click handler through createArchiveSession's prepare then confirm.
- save, open, start and fork switch to another conversation, so confirm resolves
  'stale' with the platform's value. The platform closes the stage on every
  switch (stage:close): reopen it with sdk.stage.open() on conversation:switch.
  One archive action runs at a time; BUSY refusals count toward the 10 a minute.
- createHistoryReader needs sdk.history; check history.capabilities().available
  before using it and keep the card playable without it.
