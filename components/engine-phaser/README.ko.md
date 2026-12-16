# Phaser 4 어댑터

게임 카드의 스테이지(게임이 페이지 전체를 채우는 화면)에서 Phaser 4 씬을 실행해요. 게임 상태는 게임 코어가 보관하고, 씬은 그 상태를 화면에 그리고 탭을 명령으로 바꾸는 일만 해요. Phaser의 생명 주기는 어댑터가 맡아요. 크기 조정, 일시 정지, 소리 잠금 해제를 처리하고, 플레이어가 스테이지를 떠나면 정리까지 해요.

이 컴포넌트에는 Phaser 4.3.0, 어댑터, 바로 플레이할 수 있는 항구 템플릿이 들어 있어요.

## 언제 쓰나요

- 2D 게임이에요. 스프라이트, 타일, 간단한 물리, 트윈을 써요.
- Phaser의 로더, 입력, 사운드는 쓰고 싶지만 저장 기능은 쓰지 않을 때예요. 진행 상황은 게임 코어에 있어서 새로고침, 대화 전환, 되감기 뒤에도 남아요.

3D 게임이라면 `official/engine-three`를 쓰세요. HTML 버튼과 텍스트만으로 만든 카드라면 어댑터가 둘 다 필요 없어요.

## 설치

```sh
hearthroom component add official/engine-phaser --dir my-game
hearthroom media manifest my-game
```

`official/game-core`도 함께 설치돼요. 파일은 `assets/components/official/engine-phaser@<version>/`에 들어가요. 에셋 매니페스트는 각 파일을 경로로 불러요. 불러올 두 파일에는 짧은 키를 붙여 두세요. 예를 들어 `dist/phaser.esm.min.js`는 `engine/phaser`, `dist/index.mjs`는 `engine/adapter`로요. 그러면 컴포넌트를 업데이트해도 코드를 고치지 않아도 돼요.

## 최소 예제

```js
const Phaser = (await import(url('engine/phaser'))).default;
const { createPhaserAdapter } = await import(url('engine/adapter'));

const scene = {
  preload(ctx) { ctx.load('boat'); },              // 에셋 매니페스트에 있는 키
  create(ctx) {
    const { boat } = ctx.game.state;
    ctx.sprite = ctx.scene.add.image(boat.x * 64, boat.y * 64, 'boat');
    ctx.scene.input.on('pointerdown', (p) => ctx.dispatch('move', { x: p.x, y: p.y }));
  },
  onEvents(ctx, events) {
    for (const e of events) if (e.type === 'boat:moved') ctx.sprite.setPosition(e.x * 64, e.y * 64);
  },
};

sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)`는 실행 규칙에서와 같이 카드의 에셋 매니페스트에서 주소를 읽어요. `game`은 `official/game-core`의 `createGame`으로 만들어요.

## 인터페이스

`createPhaserAdapter({ Phaser, sdk, scene, config })`

- `config`는 Phaser 게임 설정에 합쳐져요(예: `backgroundColor`, `scale.min`/`scale.max`). 어댑터는 항상 컨테이너 크기에 맞춰 바뀌는 모드를 쓰고, 이미지는 CORS로 불러와요.

직접 작성하는 `scene` 객체:

| 훅 | 호출 시점 |
|---|---|
| `create(ctx)` | 필수. `ctx.game.state`로 화면 객체를 만들어요 |
| `preload(ctx)` | `create` 전. `ctx.load(key)`로 에셋을 대기열에 넣어요 |
| `update(ctx, time, delta)` | 일시 정지 상태가 아닐 때 매 프레임 |
| `onEvents(ctx, events)` | 명령 하나가 만든 이벤트를 받을 때 |
| `rebuild(ctx, state)` | 복원 뒤(불러오기, 되감기, 대화 전환). 작성하지 않으면 어댑터가 씬을 비우고 `create`를 다시 호출해요 |
| `snapshotTransient(ctx)` / `restoreTransient(ctx, data)` | 다시 마운트할 때 게임 상태에 속하지 않는 효과를 유지하려고 |

`ctx`가 주는 것:
- `scene`, Phaser 씬
- `Phaser`, `game`, `adapter`
- `dispatch(name, args)`, 플레이어 명령을 보내요
- `url(key)`
- `load(key, kind?)`, 매니페스트에 있는 이미지, 오디오, JSON 파일을 불러와요

어댑터 자체:

| 메서드 | 하는 일 |
|---|---|
| `mount(el, game)` | `el` 안에서 Phaser를 시작해요 |
| `unmount()` | Phaser를 정리해요 |
| `pause()` / `resume()` | 게임 루프와 소리를 멈추고 다시 시작해요 |
| `resize()` | 캔버스를 지금 바로 컨테이너 크기에 맞춰요 |
| `setMuted(on)` | 소리를 끄거나 켜요 |

## 제한

- 씬 안에서 상태를 바꾸지 마세요. 상태를 바꾸려면 명령을 보내세요. 그렇지 않으면 리플레이 결과가 플레이어가 본 화면과 달라져요.
- 레이아웃을 바꾼 뒤, 새 턴의 입력을 받기 전에 `adapter.resize()`를 호출하세요. Phaser의 `scale.refresh()`를 직접 호출하지는 마세요.
- 어댑터는 페이지가 숨겨지면 일시 정지해요. 첫 탭에서 소리 잠금을 풀고, `stage:close`와 `dispose`를 받으면 언마운트해요.
- 카드가 자체 버튼으로 스테이지를 닫으면 `stage:close`가 오지 않아요. 같은 정리 작업을 하는 `official/game-barrier`의 닫기 버튼을 쓰세요.
- 스크립트와 에셋은 에셋 매니페스트를 통해서만 불러오세요. 그래야 같은 카드가 라이브러리 호스팅과 GitHub 호스팅에서 모두 동작해요.

`dist/templates/harbor.mjs`는 완성된 작은 게임이에요. `harborScene`과 항구 게임 정의를 내보내요. 자세한 내용은 `official/template-harbor`를 보세요.
