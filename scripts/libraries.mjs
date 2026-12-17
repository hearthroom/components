// Library components: each ships one bundled dist/index.mjs built from this entry.
// `copy` lists source files shipped unchanged next to it.
export const LIBRARIES = {
  changelog: { entry: 'src/changelog.mjs' },
  collection: { entry: 'src/collection.mjs' },
  'map-render': { entry: 'src/index.mjs' },
  'adv-kit': { entry: 'src/index.mjs' },
  'adaptive-music': { entry: 'src/index.mjs', copy: ['src/synth-worklet.js'] },
  'virtual-input': { entry: 'src/index.mjs' },
  'ai-player-roster': { entry: 'src/index.mjs' },
  'game-turn-ux': { entry: 'src/index.mjs' },
  'game-hud-kit': { entry: 'src/index.mjs' },
  'multi-context-table': { entry: 'src/index.mjs' },
  'ai-judge': { entry: 'src/index.mjs' },
  'sfx-synth': { entry: 'src/index.mjs' },
  'game-rng-kit': { entry: 'src/index.mjs' },
  'chat-check-roll': { entry: 'src/index.mjs' },
  'game-juice': { entry: 'src/index.mjs' },
  'particle-fx': { entry: 'src/index.mjs' },
  'rpg-sheet-kit': { entry: 'src/index.mjs' },
};
