# 遊戲手感與回饋核心

`official/game-juice` 幫你把單純的數值加減，直接做成有重量的回饋：畫面震動、防死鎖頓幀、受擊閃白、物件池飄字、彈性縮放與補間動畫。這個組件適用 DOM、Canvas 2D、Phaser 與 Three.js，不需要任何圖片素材；每組手感預設都內建對應的 `official/sfx-synth` 音效名，畫面與聲音在同一幀一起落下。

所有效果都留在表現層，不會讀寫 `game-core` 的 `ctx.rng` 與 `game.state`，也會自動跟隨系統的 `prefers-reduced-motion` 設定降級。

## 怎麼跟 AI 許願用上它

做卡或打磨手感時，可以直接複製下面任一句告訴 AI：

- 「幫我的遊戲裝上 `official/game-juice` 和 `official/particle-fx`，打中敵人時加頓幀、震動、閃白跟飄字，撿到金幣時讓分數彈跳一下。」
- 「幫這張卡牌遊戲接上 `official/game-juice`，出錯時卡片抖一下，暴擊用 `juice.cue('crit')`，按鈕加上彈性回饋。」

## 什麼時候用／什麼時候不用

- **適合用**：任何 DOM、Canvas、Phaser 或 Three.js 遊戲想加上震動、頓幀、閃白、飄字、按鈕彈性回饋，或要畫面與音效同拍對齊時。
- **不用裝**：物理碰撞與鏡頭跟隨請用 `official/engine-phaser` 或 `official/engine-three`，全畫面劇情轉場請用 `official/adv-kit`，純音效合成請用 `official/sfx-synth`。

## 安裝

```sh
hearthroom component add official/game-juice --dir my-game
hearthroom media manifest my-game
```

跑完第二行後，在素材清單裡幫 `dist/index.mjs` 取一個短鍵名（例如 `game-juice`）。

## 最小範例與四種渲染接線

```js
const { createJuice } = await import(game.assets.url('game-juice'));

const juice = createJuice({
  container: playArea,  // 掛載飄字層
  shakeTarget: host,    // 可選：供 applyShake() 套震動的 DOM 容器
  sfx,                  // 可選：接上 official/sfx-synth，同幀出聲
  particles: fx,        // 可選：接上 official/particle-fx，同幀出粒子
});

// 一行同時觸發畫面、粒子與對應音效：
juice.cue('pickup', { x: 180, y: 220, text: '+30', punchTarget: scoreEl });
juice.cue('hurt', { x: 180, y: 220, text: '撞擊', flashTarget: playArea });
```

### 四種渲染器接線範例

```js
// 1. DOM 遊戲（開 autoLoop: true，沒特效時自動休眠）
const domJuice = createJuice({ container: root, shakeTarget: boardEl, autoLoop: true, sfx });
domJuice.cue('stamp', { x: 160, y: 120, text: '放行', punchTarget: stampBtn });

// 2. Canvas 2D 主迴圈
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
ctx.save();
ctx.translate(off.x, off.y);
ctx.rotate((off.angleDeg * Math.PI) / 180);
drawScene(dt);
ctx.restore();

// 3. Phaser 場景 update(time, delta)
const dt = juice.step(delta);
const off = juice.shakeOffset();
this.cameras.main.setScroll(off.x, off.y);
this.cameras.main.setRotation((off.angleDeg * Math.PI) / 180);
fx.step(dt); // 頓幀時粒子同步凝固

// 4. Three.js tick(rawDtMs)
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
camera.position.set(baseX + off.x * 0.02, baseY + off.y * 0.02, baseZ);
camera.rotation.z = (off.angleDeg * Math.PI) / 180;
fx.step(dt);
```

## 內建手感預設（感官同一拍對照表）

| 預設名 | 畫面回饋 | 對應 `sfx-synth` 音效 | 對應 `particle-fx` 粒子 |
|---|---|---|---|
| `hit` | 中度震動、55 ms 頓幀、白閃 | `hit` | `spark` |
| `crit` | 重度震動、95 ms 頓幀、金閃 | `crit` | `hitRing` |
| `hurt` | 強震動、75 ms 頓幀、紅閃 | `hurt` | `hitRing` |
| `pickup` | 輕震、金閃、得分飄字 | `pickup` | `coinShower` |
| `comboUp` | 連擊慶祝震動、36 ms 頓幀、青閃、1.55 倍倍率牌彈跳 | `levelUp` | `comboBurst` |
| `powerup` | 乾脆震動、40 ms 頓幀、青閃 | `powerup` | `spark` |
| `explode` | 最大震動、85 ms 頓幀、橘閃 | `explosion` | `explosion` |
| `heal` | 柔和綠閃、治療飄字 | `heal` | `heal` |
| `slash` | 銳利震動、45 ms 頓幀、閃白 | `slash` | `slash` |
| `stamp` | 沉穩頓挫震動、35 ms 頓幀 | `stamp` | `dust` |
| `levelUp` | 慶祝震動、金閃 | `levelUp` | `confetti` |
| `victory` | 輕震、金閃 | `victory` | `confetti` |
| `gameover` | 重震、110 ms 頓幀、紅閃 | `gameover` | `smoke` |
| `click` | 1.12 倍彈性點擊縮放 | `click` | — |
| `reject` | 短震、淡紅閃光 | `cancel` | `dust` |

## API 速查

- `createJuice({ container?, shakeTarget?, reducedMotion?: 'auto'|boolean, maxShakePx?: 14, maxShakeDeg?: 2.5, maxHitstopMs?: 250, maxFloatingTexts?: 40, autoLoop?: false, sfx?, particles?, onCue? })`
- `step(rawDtMs)`：推進震動、閃光、飄字、縮放與補間，回傳視覺用 `dt`（頓幀時為 `0`）。固定步長規則請用原始時間，避免影響重播一致性。
- `shake(trauma, { dirX?, dirY?, decay? })`、`shakeOffset()`、`applyShake(el?)`
- `hitstop(durationMs)`：單次凍結上限 250 ms，並有滑動窗口防死鎖保護，連擊也不會卡死畫面。
- `setTimeScale(scale, durationMs?)`：夾限在 `[0.05, 4]`，到期依真實時間回復為 `1`。
- `flash(el | (ratio) => void, { color?, durationMs?, opacity? })`
- `floatingText({ text, x, y, preset?: 'damage'|'crit'|'heal'|'coin'|'combo'|'info', color?, scale?, durationMs? })`：僅用 `textContent` 寫字並複用固定 DOM 池。
- `tween({ from, to, durationMs, ease?, onUpdate, onDone?, ignoreHitstop? })`（`linear`、`outCubic`、`inOutQuad`、`outBack`、`outElastic`、`outBounce`）
- `punch(el | (scale) => void, { scale?, durationMs?, ease? })`
- `impact(opts)`、`cue(preset, overrides?)`、 `clear()`、 `setSfx(sfx)`、`setParticles(fx)`、`setReducedMotion(on)`、`destroy()`
- 飄字樣式可用 CSS 變數自訂（`JUICE_CSS_VARS`）：`--hr-juice-font`、`--hr-juice-stroke`、`--hr-juice-damage`、`--hr-juice-crit`、`--hr-juice-heal`、`--hr-juice-coin`、`--hr-juice-combo`、`--hr-juice-info`。
