import { createGame, type EngineAdapter, type GameDefinition, type Sdk } from '../contracts/game.js';

interface State { position: number }
const definition = {
  id: 'example',
  saveVersion: 1,
  initial: () => ({ position: 0 }),
  commands: {
    move: {
      description: 'Move',
      schema: { type: 'object' },
      apply(state: State, { by }: { by: number }) {
        state.position += by;
        return [{ type: 'position' }];
      },
    },
  },
} satisfies GameDefinition<State>;

declare const sdk: Sdk;
declare const adapter: EngineAdapter<State>;
const game = createGame(definition, sdk, { seed: 'example' });
game.dispatch('move', { by: 1 }, { source: 'player' });
adapter.rebuild(game.replay(game.log()));
// @ts-expect-error The model can only propose a validated command.
game.dispatch('move', { by: 1 }, { source: 'remote' });

game.on('turn:needs-attention', (event) => {
  if (event.channel === 'main' && event.delivery === 'unknown') {
    const charged: number | null = event.charged;
    void charged;
  }
});
game.on('capability:missing', (event) => {
  const capability: 'contexts' | 'cardTools' | 'saves' | 'archive' | 'shared' = event.capability;
  void capability;
});
