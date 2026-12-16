# Phaser 4 適配

讓 Phaser 4 場景跑在遊戲卡的全頁舞台（遊戲佔滿整頁的畫面）上。遊戲狀態由遊戲核心保管，場景只負責畫出來，並把點擊轉成指令。Phaser 的生命週期交給適配層處理：調整尺寸、暫停、解鎖音效，玩家離開舞台時也會一併收掉。

組件內含 Phaser 4.3.0、適配層，以及一個可以直接玩的港口範本。

## 什麼時候用

- 遊戲是 2D 的：精靈圖、地圖格、簡單物理、補間動畫。
- 想用 Phaser 的載入、輸入與音效，但不用它的存檔：進度放在遊戲核心，重新整理、切換對話、回溯之後都還在。

3D 遊戲改用 `official/engine-three`。整張卡只有 HTML 按鈕和文字的話，兩個適配都不需要。

## 安裝

```sh
hearthroom component add official/engine-phaser --dir my-game
hearthroom media manifest my-game
```

會一併裝上 `official/game-core`。檔案放在 `assets/components/official/engine-phaser@<版本>/`，素材清單預設用路徑當鍵名。替要載入的兩個檔案改個短鍵名，例如 `dist/phaser.esm.min.js` 叫 `engine/phaser`、`dist/index.mjs` 叫 `engine/adapter`，之後更新組件就不必改程式。

## 最小範例

```js
const Phaser = (await import(url('engine/phaser'))).default;
const { createPhaserAdapter } = await import(url('engine/adapter'));

const scene = {
  preload(ctx) { ctx.load('boat'); },              // 素材清單裡的鍵名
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

`url(key)` 跟啟動規則一樣，從卡片的素材清單取網址；`game` 來自 `official/game-core` 的 `createGame`。

## 介面

`createPhaserAdapter({ Phaser, sdk, scene, config })`

`config` 會併進 Phaser 的遊戲設定，例如 `backgroundColor`、`scale.min`／`scale.max`。適配層固定使用隨容器縮放的模式，圖片一律以 CORS 載入。

你提供的 `scene`：

| 函式 | 呼叫時機 |
|---|---|
| `create(ctx)` | 必填，依 `ctx.game.state` 建立畫面物件 |
| `preload(ctx)` | `create` 之前，用 `ctx.load(key)` 排入素材 |
| `update(ctx, time, delta)` | 沒暫停時每一幀 |
| `onEvents(ctx, events)` | 收到一個指令產生的事件 |
| `rebuild(ctx, state)` | 還原之後（載入、回溯、切換對話）。沒寫的話，適配層會清空場景再呼叫一次 `create` |
| `snapshotTransient(ctx)`／`restoreTransient(ctx, data)` | 重新掛載時保留不屬於遊戲狀態的效果 |

`ctx` 提供：
- `scene`（Phaser 場景）；
- `Phaser`、`game`、`adapter`；
- `dispatch(name, args)`，送出玩家指令；
- `url(key)`；
- `load(key, kind?)`，載入素材清單裡的圖片、音效或 JSON。

適配層本身：

| 方法 | 作用 |
|---|---|
| `mount(el, game)` | 在 `el` 裡啟動 Phaser |
| `unmount()` | 收掉 Phaser |
| `pause()`／`resume()` | 停止、恢復遊戲迴圈與音效 |
| `resize()` | 立刻把畫布調成容器大小 |
| `setMuted(on)` | 切換靜音 |

## 限制

- 不要在場景裡改狀態，要改就送指令；否則回放出來的結果會和玩家看到的不一樣。
- 改了版面、開放新一回合的輸入之前，呼叫 `adapter.resize()`。不要自己呼叫 Phaser 的 `scale.refresh()`。
- 頁面隱藏時會自動暫停；第一次點擊時解鎖音效；收到 `stage:close` 與 `dispose` 時收掉。
- 卡片自己的按鈕關掉舞台時，平台不會送出 `stage:close`。請用 `official/game-barrier` 的關閉鍵，它會做同樣的收尾。
- 腳本與素材一律從素材清單載入，同一張卡在素材庫與 GitHub 託管下都能用。

`dist/templates/harbor.mjs` 是一個完整的小遊戲，匯出 `harborScene` 與港口的遊戲定義，詳見 `official/template-harbor`。
