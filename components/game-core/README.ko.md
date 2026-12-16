# 게임 코어

게임 코어는 Hearthroom 샌드박스 게임의 규칙을 실행하는 컴포넌트입니다. 시작 상태와 토큰 줍기, 턴 끝내기 같은 명령을 정의하면 코어가 동작을 검사하고 JSON 상태를 갱신한 뒤 결과를 화면에 알립니다.

## 언제 사용하나요?

버튼, 키보드 입력, 모델의 도구 호출에 같은 규칙을 적용할 때 사용합니다. 문제가 생긴 플레이를 같은 시작 상태와 난수 시드로 재현하면 규칙이 어떻게 동작했는지 확인할 수 있습니다. 화면은 카드에서 DOM으로 구성하거나 게임 엔진 어댑터로 그릴 수 있습니다.

## 카드에 설치하기

컴포넌트 카탈로그에 접근할 수 있는 계정으로 로그인한 뒤 `hearthroom component add --help`로 CLI가 컴포넌트 명령을 지원하는지 확인하세요. 샌드박스 카드 폴더의 상위 폴더에서 실행하고, `my-game`을 실제 폴더 이름으로 바꾸세요.

```sh
hearthroom component add official/game-core --dir my-game
hearthroom component verify my-game
```

선택한 버전과 설치 경로는 `hearthroom.lock.json`에 기록됩니다. 다른 제작자도 같은 버전을 사용할 수 있도록 카드와 함께 보관하세요.

## 동작 한 번 실행하기

Node.js 24 이상을 사용하세요. 예제를 `my-game/demo-counter.mjs`로 저장하세요. 로컬에서는 빈 객체를 SDK로 전달해 카운터 규칙을 확인할 수 있습니다.

```js
import { readFile } from 'node:fs/promises';

const lockUrl = new URL('./hearthroom.lock.json', import.meta.url);
const { components } = JSON.parse(await readFile(lockUrl, 'utf8'));
const core = components.find(({ id }) => id === 'official/game-core');
if (!core) throw new Error('Install official/game-core first.');

const { createGame } = await import(new URL(`${core.dir}/dist/index.mjs`, import.meta.url));
const game = createGame({
  id: 'demo-counter',
  saveVersion: 1,
  initial: () => ({ tokens: 0 }),
  commands: {
    collect: {
      description: 'Collect one token',
      schema: { type: 'object', additionalProperties: false },
      apply(state) {
        state.tokens += 1;
        return [{ type: 'token:collected' }];
      },
    },
  },
}, {}, { seed: 'counter-demo' });

const move = game.dispatch('collect', {});
if (!move.ok) throw new Error(move.error);
console.log(game.state.tokens); // 1
```

실행하면 터미널에 `1`이 출력됩니다.

```sh
node my-game/demo-counter.mjs
```

## 카드에 연결하기

샌드박스에서 카드의 시작 함수에 SDK를 전달합니다. 카드 빌드에서는 에셋 URL을 찾는 데 쓰는 매니페스트를 준비합니다. 둘 다 `createGame(definition, sdk, { assetManifest })`에 전달하세요. [항구 카드 시작 예제](../../cards/harbor/launch.mjs)

`game.on('state:change', () => render(game.state))`로 동작이나 복원 후 화면을 갱신하세요. 저장 기능을 쓰는 게임은 `await game.save.restore()`가 `true`를 반환하면 플레이를 재개합니다. 플레이어가 새 게임을 확인하면 `game.save.startNew()`를 호출하고, `true`를 반환할 때만 입력을 받으세요.

| 인터페이스 | 쓰임새 |
| --- | --- |
| `game.dispatch(name, args)`, `game.state` | 동작을 검사하고 실행한 다음 갱신된 상태를 읽습니다. |
| `game.log()`, `game.replay(log)`, `hashState(state)` | 같은 시작점에서 동작을 리플레이하고 상태를 비교합니다. 리플레이는 확인할 상태를 반환합니다. |
| `game.turn.plan(steps)`, `game.turn.run(quote, { maxCharge })` | 예상 포인트와 한도를 보여 주고 플레이어가 확인하면 실행합니다. 설정된 형식 수정 재요청은 한도에 포함됩니다. |
| `game.save.restore()`, `game.save.checkpoint()` | 현재 대화의 진행 상태를 복원하거나 체크포인트를 저장합니다. |
| `game.assets.url(key)`, `game.assets.preload(group)` | 매니페스트에 등록된 에셋 URL을 가져오거나 그룹 단위로 미리 불러옵니다. |

## 사용 시 제약

- 상태와 명령의 인자는 JSON으로 표현할 수 있어야 합니다. 명령 처리에서 난수가 필요하면 `ctx.rng`를 사용해 같은 동작을 재현할 수 있게 하세요.
- 포인트가 드는 턴에는 쓰기 가능한 저장소, 현재 대화에서 확인된 진행 상태, 해당 단계에 필요한 SDK 기능이 있어야 합니다. 전송 결과가 불확실하면 보류하고, 플레이어가 결과 확인을 선택했을 때 `game.turn.resume({ manual: true })`를 호출하세요.
- 비밀 정보는 모델 입력에서 제외하세요. 숨김 상태를 쓰는 단계는 `replay: 'none'`을 지정하고 모델에 필요한 정보만 전달할 수 있습니다.
- 저장 공간에는 한도가 있습니다. 다른 화면의 최신 진행 상태가 발견되거나 현재 상태를 확인할 수 없으면 `game.locked`에 따라 페이지를 새로고침하거나 나갔다가 이 카드를 다시 열도록 안내하세요.

시작 절차, 포인트가 드는 턴, 저장 상태 복원은 아래 문서를 참고하세요. [연동 가이드](./AGENTS.md) · [TypeScript 타입](../../contracts/game.d.ts)
