# Three.js 어댑터

게임 카드의 스테이지(게임이 페이지 전체를 채우는 화면)에서 Three.js 씬을 실행해요. 게임 상태는 게임 코어가 보관하고, 씬은 그 상태로 메시를 만들고 탭을 명령으로 바꿔요. 렌더러, 카메라, 선택 판정, 모든 GPU 리소스는 어댑터가 맡아요. 플레이어가 떠나면 리소스를 해제하고, 브라우저가 WebGL 컨텍스트를 잃으면 다시 만들어요.

`dist/index.mjs`는 Three.js r187과 어댑터를 담은 모듈 하나예요. 이 컴포넌트에는 바로 플레이할 수 있는 항구 템플릿도 들어 있어요.

## 언제 쓰나요

- 3D 게임이에요. 지오메트리와 이미지 텍스처를 쓰고, 카메라를 직접 움직여요.
- Three.js는 쓰고 싶지만 게임 루프, 크기 조정, 일시 정지, 컨텍스트 손실 처리, 리소스 해제를 직접 작성하고 싶지 않을 때예요.

2D 게임이라면 `official/engine-phaser`를 쓰세요.

## 설치

```sh
hearthroom component add official/engine-three --dir my-game
hearthroom media manifest my-game
```

`official/game-core`도 함께 설치돼요. 파일은 `assets/components/official/engine-three@<version>/`에 들어가요. 에셋 매니페스트에서 `dist/index.mjs`에 `engine/three` 같은 짧은 키를 붙여 두세요. 그러면 컴포넌트를 업데이트해도 코드를 고치지 않아도 돼요.

## 최소 예제

```js
const { THREE, createThreeAdapter } = await import(url('engine/three'));

const scene = {
  async create(ctx) {
    ctx.camera.position.set(0, 8, 8);
    ctx.camera.lookAt(0, 0, 0);
    ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x335577, 2));
    const map = await ctx.texture('crate');            // 에셋 매니페스트에 있는 키
    if (!ctx.active()) return;                          // 불러오는 동안 플레이어가 떠났어요
    ctx.box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map }));
    ctx.scene.add(ctx.box);
  },
  pick(ctx, hits) { if (hits.length) ctx.dispatch('open', {}); },
  onEvents(ctx, events) { for (const e of events) if (e.type === 'box:opened') ctx.box.rotation.y += 1; },
};

sdk.stage.open('full');
const adapter = createThreeAdapter({ THREE, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)`는 실행 규칙에서와 같이 카드의 에셋 매니페스트에서 주소를 읽어요. `game`은 `official/game-core`의 `createGame`으로 만들어요.

## 인터페이스

`createThreeAdapter({ THREE, sdk, scene, options })`

- `options.renderer`는 `WebGLRenderer`에 그대로 전달돼요.
- `options.fov`는 카메라 시야각을 정해요(기본값 50).

직접 작성하는 `scene` 객체:

| 훅 | 호출 시점 |
|---|---|
| `create(ctx)` | 필수. `ctx.game.state`로 씬을 만들어요 |
| `update(ctx, dt)` | 매 프레임. `dt`는 직전 프레임부터 지난 초(최대 0.1)예요 |
| `onEvents(ctx, events)` | 명령 하나가 만든 이벤트를 받을 때 |
| `rebuild(ctx, state)` | 복원 뒤(불러오기, 되감기, 대화 전환). 작성하지 않으면 어댑터가 씬을 비우고 `create`를 다시 호출해요 |
| `pick(ctx, hits, event)` | 탭한 뒤. 탭한 위치의 레이캐스트 결과를 받아요. 명령은 여기서 보내세요 |
| `key(ctx, event)` | 캔버스에 포커스가 있을 때 키를 누르면 |
| `resize(ctx, width, height)` | 스테이지 크기가 바뀔 때(CSS 픽셀) |
| `dispose(ctx)` | 정리하기 직전. 직접 만든 리소스를 해제하세요 |

`ctx`가 주는 것:
- `THREE`, `scene`, `camera`, `renderer`, `game`, `adapter`
- `dispatch(name, args)`, 플레이어 명령을 보내요
- `url(key)`
- `texture(key)`, 이미지 텍스처를 한 번만 불러와요
- `audio(key)`, 게임 코어가 미리 불러 둔 소리를 디코딩해요
- `active()`, 이번 마운트가 끝나면 false를 돌려줘요

어댑터에는 `mount(el, game)`, `unmount()`, `pause()`, `resume()`, `resize()`, `setMuted(on)`이 있어요.

## 제한

- 씬 안에서 상태를 바꾸지 마세요. 상태를 바꾸려면 명령을 보내세요. 그렇지 않으면 리플레이 결과가 플레이어가 본 화면과 달라져요.
- 드로잉 버퍼는 최대 240만 픽셀, 기기 픽셀 비율 2까지예요. 휴대폰에서 돌아갈 씬은 작게 유지하세요. 항구 템플릿은 드로 콜 24회, 삼각형 2만 개 미만으로 유지해요.
- 비동기 작업을 마친 뒤에는 씬을 건드리기 전에 `ctx.active()`를 확인하세요.
- 레이아웃을 바꾼 뒤, 새 턴의 입력을 받기 전에 `adapter.resize()`를 호출하세요.
- 어댑터는 페이지가 숨겨지거나 WebGL 컨텍스트를 잃으면 일시 정지하고, 컨텍스트가 돌아오면 다시 만들어요. `stage:close`와 `dispose`를 받으면 지오메트리, 머티리얼, 텍스처, 렌더러를 해제해요.
- 카드가 자체 버튼으로 스테이지를 닫으면 `stage:close`가 오지 않아요. 같은 정리 작업을 하는 `official/game-barrier`의 닫기 버튼을 쓰세요.

`dist/templates/harbor.mjs`는 완성된 작은 게임이에요. `harborScene`과 항구 게임 정의를 내보내요. 자세한 내용은 `official/template-harbor`를 보세요.
