# 게임 차단 화면과 복귀 입구

게임 카드가 혼자 처리하면 안 되는 순간을 이 컴포넌트가 맡아요. 한 번 호출하면 카드에 다음 화면이 생겨요.
- 이 사이트에서 카드를 플레이할 수 없을 때 보여 주는 안내
- 메인 대화 단계가 끝나지 않았을 때 뜨는 대화상자
- 대화 기록에서 진행 상황을 복원하자는 제안
- 플레이어가 스테이지(게임이 페이지 전체를 채우는 화면)를 떠난 뒤 입력창 위에 나타나는 **게임으로** 입구
- 대화로 돌아가는 버튼(전체 화면 스테이지가 사이트의 뒤로 가기 버튼을 가리기 때문이에요)

모든 화면은 번체 중국어, 간체 중국어, 영어, 일본어, 한국어로 제공되고, 색은 대화 페이지의 테마를 따라요.

## 언제 쓰나요

`official/game-core`로 만들고 전체 화면 스테이지를 여는 게임 카드라면 모두 이 컴포넌트를 쓰세요. 스테이지가 사이트의 뒤로 가기 버튼을 가리기 때문에, 이 컴포넌트가 없으면 플레이어가 대화로 돌아갈 방법이 없어요. 다음 경우를 처리해요.

- 게임에 필요한 기능이 사이트에 없을 때(예: 추가 AI 호출)
- 어떤 턴의 메인 대화 메시지가 실패했거나 결과를 알 수 없을 때
- 플레이어가 되감기, 분기, 대화 전환을 했는데 이 대화에 저장 데이터가 없을 때
- 플레이어가 스테이지를 닫았다가 이어서 하고 싶을 때

## 설치

```sh
hearthroom component add official/game-barrier --dir my-game
hearthroom media manifest my-game
```

`official/game-core`도 함께 설치돼요. 에셋 매니페스트에서 `dist/index.mjs`에 `barrier` 같은 짧은 키를 붙여 두세요.

## 최소 예제

```js
const { createBarrier } = await import(url('barrier'));

const barrier = createBarrier({
  sdk, game, root,                          // root: 스테이지 안에 있는, 위치가 지정된 요소
  mount: () => adapter.mount(host, game),   // 플레이어가 돌아오면 다시 호출돼요
  unmount: () => adapter.unmount(),
  onNewGame: () => startNewGame(),          // 있어야 대화 기록에서 복원할 수 있어요
});
header.prepend(barrier.closeButton({ onClose: saveDraft }));

await game.save.restore();
await barrier.whenPlayable();               // 사이트에서 플레이할 수 없는 동안 여기서 기다려요
await adapter.mount(host, game);
barrier.mounted();
```

차단 화면은 `game.save.restore()`와 `game.turn.resume()`보다 먼저 만드세요. 새로고침했을 때 메인 대화 단계가 아직 진행 중일 수 있어요.

## 인터페이스

`createBarrier(options)`의 옵션:

| 옵션 | 의미 |
|---|---|
| `sdk`, `game`, `root` | 샌드박스 sdk, 게임, 스테이지 안의 요소. 패널은 `root` 위를 덮어요 |
| `mount()`, `unmount()` | 엔진을 화면에 올리고 내려요 |
| `onNewGame()` | 선택. 이 대화에서 새 게임을 시작해요. 게임 코어가 시작을 거부하면 `false`를 돌려주세요 |
| `onRetry()` | 선택. 메인 대화 단계가 전송되지 않았을 때 **다시 시도**를 추가해요 |
| `needs` | 게임에 필요한 기능(기본값 `['contexts']`, 메인 대화만 쓰는 카드는 `[]`) |
| `canRestore()` | 선택. 카드 자체 잠금이에요. false를 돌려주면 복원 제안을 보류해요 |
| `onStripChange(height)` | 맨 위의 복원 안내 줄이 나타나거나 사라질 때 호출돼요 |
| `text` | 내보낸 `BARRIER_TEXT`의 아무 키나 덮어써요 |

돌려받는 차단 화면 객체:

| 멤버 | 하는 일 |
|---|---|
| `whenPlayable()` | 사이트에서 카드를 플레이할 수 있게 되면 resolve돼요 |
| `mounted()` | 엔진이 화면에 올라왔다고 알려요 |
| `closeButton({ className, onClose })` | 대화로 돌아가는 버튼을 돌려줘요. 누르면 `onClose`를 실행하고, 스테이지를 닫고, 엔진을 내려요 |
| `offerRestore()` / `offerHistoryRestore()` | 복원 대화상자나 복원 안내 줄을 직접 띄워요 |
| `blocked`, `restoreOffered` | 현재 상태 |

플레이어에게 보이는 화면:
- **A**(사이트에서 플레이할 수 없음): 대화로 돌아가는 버튼이 있는 전체 패널
- **B**(메인 대화 단계가 끝나지 않음): **게임으로** 버튼이 있는 대화상자. 단계가 전송되지 않았으면 **다시 시도**도 있어요
- **R**(이 대화에 저장 데이터가 없음): **대화 기록에서 복원** 또는 **새 판 시작**
- **안내 줄**: 대화 기록에 이전 진행 상황이 있을 수 있을 때 맨 위에 조용히 뜨는 줄
- **복귀 입구**: 스테이지가 닫힌 뒤 입력창 위에 나타나는 **게임으로**

모든 전체 패널에는 대화로 돌아가는 버튼도 있어요. 패널이 떠 있는 동안에는 카드 자체의 닫기 버튼이 숨겨져요.

## 제한

- `root`에는 위치가 지정되어 있어야 해요(`relative` 또는 `absolute`).
- 추가 AI 호출 단계에서는 차단 화면이 뜨지 않아요. 결과는 카드 자체의 상태 줄에 보여 주고, 0으로 정산된 단계만 무료라고 표시하세요.
- `onNewGame`을 넘기면 복원 제안은 차단 화면이 맡아요. 직접 만든 '저장 데이터 없음' 패널을 띄우지 말고, 자동으로 진행되는 흐름에서 대화 기록으로 복원하지도 마세요.
- 게임 코어가 잠근 게임(`newer_progress`, `progress_unverified`)에서는 차단 화면이 복원 제안을 거둬들여요. 카드는 새로고침을 안내하는 문장만 텍스트로 보여 주고, 새로고침 버튼은 두지 않아요.
- 안내 줄을 헤더 아래에 두려면 `root`에 `--hr-game-strip-top`을 설정하세요.
- `sdk.stage.close()`를 직접 호출하면 `stage:close`가 오지 않아요. 같은 정리 작업을 하는 `closeButton`을 쓰세요.
- 차단 화면은 `document.head`에 전역 스타일시트 `#hr-game-barrier-css` 하나를 추가해요.
