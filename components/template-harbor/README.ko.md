# 항구 템플릿

게임 코어로 만든 작고 완결된 게임이에요. 플레이어는 6×6 격자 위에서 배를 몰아 화물 상자를 싣고, 부두에서 팔아요. 연료가 떨어지기 전에 10코인을 모으면 이겨요. 항로 한 구간마다 AI 항만 관리인이 날씨를 정해요.

읽고 베껴 쓰라고 만든 템플릿이에요. 짧은 파일 하나에 명령, 이벤트, 시드로 정해지는 무작위 상자 배치, 다른 명령과 똑같이 답을 검사하는 AI 단계, AI가 올바른 답을 주지 않을 때 대신 적용되는 규칙이 모두 들어 있어요.

## 언제 쓰나요

- 첫 게임 카드를 만들고 있고, 동작하는 출발점이 필요할 때
- 게임이 AI를 기다리지 않게 하면서 AI 호출을 턴에 넣는 방법을 보고 싶을 때
- 사이트, 어댑터, 게시 과정을 테스트하는데 저장, 복원, 유료 단계를 모두 거치는 짧은 게임이 필요할 때

## 설치

```sh
hearthroom component add official/template-harbor --dir my-game
hearthroom media manifest my-game
```

`official/game-core`도 함께 설치돼요. 화면을 그리려면 `official/engine-phaser`나 `official/engine-three`도 추가하세요. 두 컴포넌트 모두 `dist/templates/harbor.mjs`를 포함하고, 이 파일 하나에 이 게임과 그 씬이 함께 들어 있어요.

항만 관리인에게는 추가 AI 호출 설정 하나와 도구 하나가 필요해요.
- `templates/contexts/harbormaster.json`과 그 프리셋을 카드의 `contexts/`에 복사하세요.
- `templates/tools.json`에 있는 도구를 `card.json`의 `tools`에 추가하세요.

## 최소 예제

```js
const { createGame } = await import(url('core'));
const { harbor, harborScene } = await import(url('engine/harbor'));   // dist/templates/harbor.mjs
const { createPhaserAdapter } = await import(url('engine/adapter'));
const Phaser = (await import(url('engine/phaser'))).default;

const game = createGame(harbor, sdk, { assetManifest: MANIFEST });
await game.save.restore();          // 저장 데이터가 없으면 씬이 새 게임을 시작해요
sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate' }) });
await adapter.mount(sdk.stage.el(), game);
```

상태 줄, 유료 날씨 예보 단계, 차단 화면까지 갖춘 전체 실행 규칙은 이 저장소의 `cards/harbor/launch.mjs`를 보세요.

## 인터페이스

`dist/harbor.mjs`가 내보내는 것:
- `harbor`, 게임 정의
- `SIZE`, `DOCK`, `GOAL`
- `crateCells(state)`

| 명령 | 보내는 쪽 | 효과 |
|---|---|---|
| `start` | 시스템 | 새 판을 준비해요. 배는 부두에, 연료는 30, 화물 상자를 배치해요 |
| `move` | 플레이어 | `{ dir: 'n' \| 's' \| 'e' \| 'w' }`: 한 칸 이동해요. 연료가 1, 폭풍일 때는 2 들어요. 안개가 끼면 상자를 최대 두 개까지만 실을 수 있어요 |
| `dock` | 플레이어 | 부두에서 화물을 팔고(잔잔한 날씨에는 두 배 가격) 연료를 4 채워요 |
| `weather` | 모델 또는 시스템 | `{ kind: 'calm' \| 'fog' \| 'storm', line? }`: 다음 구간의 날씨를 정해요. 항만 관리인의 한마디를 붙일 수 있어요 |

게임이 내보내는 이벤트:

| 이벤트 | 시점 |
|---|---|
| `harbor:started` | 새 판이 준비됐을 때 |
| `boat:moved` | 배가 한 칸 움직였을 때 |
| `crate:picked` | 배가 화물 상자를 실었을 때 |
| `cargo:sold` | 부두에서 화물을 팔았을 때 |
| `harbor:over` | 게임에서 이기거나 졌을 때 |
| `weather:changed` | 다음 구간의 날씨가 바뀌었을 때 |

날씨 예보 단계는 `harbormaster`에 `weather` 도구를 호출하도록 요청해요. 도구의 스키마가 `weather` 명령의 스키마와 같아서, 게임 코어는 모델의 호출도 다른 명령과 똑같이 검사해요.

## 제한

- 날씨 예보는 유료 모델 호출이에요. 실행하기 전에 비용을 보여 주세요. 템플릿이 스스로 포인트를 차감하는 일은 없어요.
- 모델이 올바른 호출을 주지 않으면, 코인 수에 따라 날씨를 돌아가며 정하는 규칙이 대신 적용돼요. 게임은 모델을 기다리지 않아요.
- 이 게임에는 `contexts` 기능(추가 AI 호출)이 필요해요. 이 기능이 없는 사이트에서는 `official/game-barrier`가 “지금은 못 해요” 패널을 보여 줘요.
- 예제 실행 규칙에 있는 문구는 영어와 번체 중국어로 된 임시 문구예요. 실제 카드에서는 직접 작성하세요.
