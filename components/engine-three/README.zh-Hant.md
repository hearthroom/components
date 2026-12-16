# Three.js 適配

讓 Three.js 場景跑在遊戲卡的全頁舞台（遊戲佔滿整頁的畫面）上。遊戲狀態由遊戲核心保管，場景依狀態搭出模型，並把點擊轉成指令。渲染器、相機、點選判定與所有 GPU 資源都交給適配層：玩家離開時釋放，瀏覽器丟掉 WebGL 環境後也會重建。

`dist/index.mjs` 是把 Three.js r187 與適配層打包在一起的單一模組。組件另附一個可以直接玩的港口範本。

## 什麼時候用

- 遊戲是 3D 的：幾何物件加圖片貼圖，相機由你控制。
- 想用 Three.js，但不想自己寫遊戲迴圈、尺寸調整、暫停、環境遺失與資源釋放。

2D 遊戲改用 `official/engine-phaser`。

## 安裝

```sh
hearthroom component add official/engine-three --dir my-game
hearthroom media manifest my-game
```

會一併裝上 `official/game-core`。檔案放在 `assets/components/official/engine-three@<版本>/`。在素材清單裡替 `dist/index.mjs` 改個短鍵名，例如 `engine/three`，之後更新組件就不必改程式。

## 最小範例

```js
const { THREE, createThreeAdapter } = await import(url('engine/three'));

const scene = {
  async create(ctx) {
    ctx.camera.position.set(0, 8, 8);
    ctx.camera.lookAt(0, 0, 0);
    ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x335577, 2));
    const map = await ctx.texture('crate');            // 素材清單裡的鍵名
    if (!ctx.active()) return;                          // 載入途中玩家已經離開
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

`url(key)` 跟啟動規則一樣，從卡片的素材清單取網址；`game` 來自 `official/game-core` 的 `createGame`。

## 介面

`createThreeAdapter({ THREE, sdk, scene, options })`

- `options.renderer` 會傳給 `WebGLRenderer`。
- `options.fov` 設定相機視角，預設 50。

你提供的 `scene`：

| 函式 | 呼叫時機 |
|---|---|
| `create(ctx)` | 必填，依 `ctx.game.state` 搭出場景 |
| `update(ctx, dt)` | 每一幀，`dt` 是距上一幀的秒數，最多 0.1 |
| `onEvents(ctx, events)` | 收到一個指令產生的事件 |
| `rebuild(ctx, state)` | 還原之後（載入、回溯、切換對話）。沒寫的話，適配層會清空場景再呼叫一次 `create` |
| `pick(ctx, hits, event)` | 點擊之後，帶著點擊位置的射線命中結果；在這裡送指令 |
| `key(ctx, event)` | 畫布取得焦點時按下按鍵 |
| `resize(ctx, width, height)` | 舞台尺寸改變時（CSS 像素） |
| `dispose(ctx)` | 收掉之前，釋放你自己建立的資源 |

`ctx` 提供：
- `THREE`、`scene`、`camera`、`renderer`、`game`、`adapter`；
- `dispatch(name, args)`，送出玩家指令；
- `url(key)`；
- `texture(key)`，同一張圖片貼圖只載入一次；
- `audio(key)`，解碼遊戲核心預先載好的音效；
- `active()`，這次掛載結束後會回傳 false。

適配層本身有 `mount(el, game)`、`unmount()`、`pause()`、`resume()`、`resize()`、`setMuted(on)`。

## 限制

- 不要在場景裡改狀態，要改就送指令；否則回放出來的結果會和玩家看到的不一樣。
- 繪圖緩衝上限是 240 萬像素、裝置像素比 2。手機上的場景要精簡，港口範本控制在 24 次繪製呼叫、2 萬個三角形以內。
- 任何非同步步驟之後，先確認 `ctx.active()` 再動場景。
- 改了版面、開放新一回合的輸入之前，呼叫 `adapter.resize()`。
- 頁面隱藏或 WebGL 環境遺失時會暫停，環境回來後重建。收到 `stage:close` 與 `dispose` 時會釋放幾何、材質、貼圖與渲染器。
- 卡片自己的按鈕關掉舞台時，平台不會送出 `stage:close`。請用 `official/game-barrier` 的關閉鍵，它會做同樣的收尾。

`dist/templates/harbor.mjs` 是一個完整的小遊戲，匯出 `harborScene` 與港口的遊戲定義，詳見 `official/template-harbor`。
