# 零素材 2D 粒子特效

`official/particle-fx` 在任何 DOM、Canvas 2D、Phaser 或 Three.js 畫面上疊一層透明粒子畫布，不用準備任何貼圖就能噴出火花、爆炸、彩帶、金幣雨、衝擊波環、刀光、治療光點與環境天氣。底層採固定大小的 TypedArray 物件池，手機畫面也能穩跑 60fps；每組爆裂預設都對應 `official/sfx-synth` 音效名，畫面與聲音同幀落下。

所有粒子都留在表現層，不讀寫 `game-core` 的 `ctx.rng` 與 `game.state`；偵測到系統 `prefers-reduced-motion` 時，會自動將粒子數降為兩成並停用閃光環。

## 怎麼跟 AI 許願用上它

做卡或補特效時，可以直接複製下面任一句告訴 AI：

- 「幫我的遊戲裝上 `official/particle-fx`，吃金幣噴 `coinShower`，怪物爆掉噴 `explosion`，過關畫面灑 `confetti` 彩帶。」
- 「把 `official/particle-fx` 跟 `official/game-juice` 接在一起，頓幀時粒子跟著凝固，背景加上柔和的 `ambient('snow')`。」

## 什麼時候用／什麼時候不用

- **適合用**：DOM、Canvas、Phaser 或 Three.js 遊戲想加爆裂特效或環境粒子，又不想找圖片貼圖時。
- **不用裝**：需要被 3D 模型遮擋的 3D 空間貼圖粒子請用 `official/engine-three`，畫面震動、頓幀與飄字請搭配 `official/game-juice`。

## 安裝

```sh
hearthroom component add official/particle-fx --dir my-game
hearthroom media manifest my-game
```

跑完第二行後，在素材清單裡幫 `dist/index.mjs` 取一個短鍵名（例如 `particle-fx`）。

## 最小範例與接線方式

```js
const { createParticleFx } = await import(game.assets.url('particle-fx'));

// 獨立使用（預設 autoLoop: true，沒有粒子時自動休眠）
const fx = createParticleFx({ container: playArea, maxParticles: 360, dprCap: 2, sfx });
fx.burst('coinShower', 195, 320);
fx.burst('hitRing', 195, 320, { colors: ['#ff4d6d', '#ffffff'] });
const weather = fx.ambient('embers', { rate: 12 });

// 停止環境粒子或卸載清理：
weather.stop();
fx.destroy();
```

### 與 `official/game-juice` 共用頓幀 `dt`（Canvas／Phaser／Three）

```js
const fx = createParticleFx({ container: playArea, autoLoop: false });
const juice = createJuice({ container: playArea, particles: fx, sfx });

// 在 rAF / Phaser update(time, delta) / Three tick(rawDt) 內：
const dt = juice.step(rawDtMs);
fx.step(dt); // 頓幀時粒子同步凝固在空中
```

## 內建預設與同幀 `sfx-synth` 對照表

| 爆裂預設 | 畫面效果 | 對應 `sfx-synth` 音效 |
|---|---|---|
| `spark` | 高速放射光線與星芒 | `hit` |
| `explosion` | 擴張衝擊波環、火焰碎片與上升煙塵 | `explosion` |
| `confetti` | 多色旋轉彩帶與飄落擺動 | `victory` |
| `coinShower` | 向上噴發的金幣光點與星芒 | `coin` |
| `comboBurst` | 雙層霓虹慶祝環、大星芒與彩片四射 | `levelUp` |
| `smoke` | 膨脹緩升的柔和煙霧 | `explosion` |
| `hitRing` | 高速打擊衝擊環與放射火花 | `hit` |
| `dust` | 落地與移動用的輕煙塵 | `step` |
| `heal` | 上升翠綠光點與 `+` 符號 | `heal` |
| `slash` | 集中斜向刀光線條與銳利星芒 | `slash` |
| `hearts` | 輕擺上升的粉紅 `♥` 符號 | `powerup` |
| `snow` | 柔和飄落雪點 | — |
| `embers` | 緩緩升起的暖色餘燼 | — |
| `trail` | 可選淡尾跡光點（移動推進用，預設靜音） | — |

環境持續粒子（`fx.ambient(preset, opts)`）：`snow`、`embers`、`dust`、`bubbles`。

零素材形狀（`BurstOverrides.shape`）：`circle`、`square`、`star`、`line`、`ring`、`glyph`。

## API 速查

- `createParticleFx({ container, maxParticles?: 360, dprCap?: 2, reducedMotion?: 'auto'|boolean, autoLoop?: true, sfx? })`
- `burst(preset, x, y, overrides?)`：在相對 `container` 的 CSS 像素座標 `(x, y)` 噴發粒子，回傳 `{ spawned, sfx }`；傳 `{ sfx: false }` 可單次不播音。
- `ambient(preset, { rate?, colors?, scale?, speed? })`：啟動持續環境發射器，回傳 `{ stop() }`。
- `step(dtMs)`：手動推進與重繪（搭配 `autoLoop: false`）。
- `clear()`、`pause()`、`resume()`、`resize()`、`setReducedMotion(on)`、`setSfx(sfx)`、`destroy()`。
