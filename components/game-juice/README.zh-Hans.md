# 游戏手感与反馈核心

`official/game-juice` 把单纯的数值增减变成有分量的互动反馈：画面震动、防死锁顿帧、受击闪白、对象池飘字、弹性缩放与补间动画。组件支持 DOM、Canvas 2D、Phaser 与 Three.js，无需图片素材；每组手感预设都内置对应的 `official/sfx-synth` 音效名，让画面与声音在同一帧触发。

所有效果只停留在表现层，不会读写 `game-core` 的 `ctx.rng` 与 `game.state`，也会自动跟随系统的 `prefers-reduced-motion` 设置降级。

## 怎么跟 AI 许愿用上它

做卡或打磨手感时，可以直接复制下面任一句发给 AI：

- 「帮我的游戏装上 `official/game-juice` 和 `official/particle-fx`，打中敌人时加上顿帧、震动、闪白和暴击飘字，捡到金币时让分数弹跳一下。」
- 「帮这张卡牌游戏接上 `official/game-juice`，操作无效时卡片抖动，关键时刻触发 `juice.cue('crit')`，按钮加上弹性反馈。」

## 什么时候用／什么时候不用

- **适合用**：DOM、Canvas、Phaser 或 Three.js 游戏需要画面震动、顿帧、闪白、飘字、弹性缩放或同帧声画联动时。
- **不用装**：物理碰撞与镜头跟随用 `official/engine-phaser` 或 `official/engine-three`，全屏剧情转场用 `official/adv-kit`，纯音效合成用 `official/sfx-synth`。

## 安装

```sh
hearthroom component add official/game-juice --dir my-game
hearthroom media manifest my-game
```

执行第二行后，在素材清单里为 `dist/index.mjs` 取一个短键名（例如 `game-juice`）。

## 最小示例与四种渲染接线

```js
const { createJuice } = await import(game.assets.url('game-juice'));

const juice = createJuice({
  container: playArea,  // 挂载飘字层
  shakeTarget: host,    // 可选：供 applyShake() 套震动的 DOM 容器
  sfx,                  // 可选：接上 official/sfx-synth，同帧发声
  particles: fx,        // 可选：接上 official/particle-fx，同帧出粒子
});

// 一行同时触发画面、粒子与对应音效：
juice.cue('pickup', { x: 180, y: 220, text: '+30', punchTarget: scoreEl });
juice.cue('hurt', { x: 180, y: 220, text: '撞击', flashTarget: playArea });
```

### 四种渲染器接线示例

```js
// 1. DOM 游戏（开启 autoLoop: true，空闲时自动休眠）
const domJuice = createJuice({ container: root, shakeTarget: boardEl, autoLoop: true, sfx });
domJuice.cue('stamp', { x: 160, y: 120, text: '放行', punchTarget: stampBtn });

// 2. Canvas 2D 主循环
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
ctx.save();
ctx.translate(off.x, off.y);
ctx.rotate((off.angleDeg * Math.PI) / 180);
drawScene(dt);
ctx.restore();

// 3. Phaser 场景 update(time, delta)
const dt = juice.step(delta);
const off = juice.shakeOffset();
this.cameras.main.setScroll(off.x, off.y);
this.cameras.main.setRotation((off.angleDeg * Math.PI) / 180);
fx.step(dt); // 顿帧时粒子同步停住

// 4. Three.js tick(rawDtMs)
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
camera.position.set(baseX + off.x * 0.02, baseY + off.y * 0.02, baseZ);
camera.rotation.z = (off.angleDeg * Math.PI) / 180;
fx.step(dt);
```

## 内置手感预设（声画同帧对照表）

| 预设名 | 画面反馈 | 对应 `sfx-synth` 音效 | 对应 `particle-fx` 粒子 |
|---|---|---|---|
| `hit` | 中度震动、55 ms 顿帧、白闪 | `hit` | `spark` |
| `crit` | 重度震动、95 ms 顿帧、金闪 | `crit` | `hitRing` |
| `hurt` | 强震动、75 ms 顿帧、红闪 | `hurt` | `hitRing` |
| `pickup` | 轻震、金闪、得分飘字 | `pickup` | `coinShower` |
| `comboUp` | 连击庆祝震动、36 ms 顿帧、青闪、1.55 倍倍率牌弹跳 | `levelUp` | `comboBurst` |
| `powerup` | 干脆震动、40 ms 顿帧、青闪 | `powerup` | `spark` |
| `explode` | 最大震动、85 ms 顿帧、橙闪 | `explosion` | `explosion` |
| `heal` | 柔和绿闪、治疗飘字 | `heal` | `heal` |
| `slash` | 锐利震动、45 ms 顿帧、闪白 | `slash` | `slash` |
| `stamp` | 沉稳顿挫震动、35 ms 顿帧 | `stamp` | `dust` |
| `levelUp` | 庆祝震动、金闪 | `levelUp` | `confetti` |
| `victory` | 轻震、金闪 | `victory` | `confetti` |
| `gameover` | 重震、110 ms 顿帧、红闪 | `gameover` | `smoke` |
| `click` | 1.12 倍弹性点击缩放 | `click` | — |
| `reject` | 短震、淡红闪光 | `cancel` | `dust` |

## API 速查

- `createJuice({ container?, shakeTarget?, reducedMotion?: 'auto'|boolean, maxShakePx?: 14, maxShakeDeg?: 2.5, maxHitstopMs?: 250, maxFloatingTexts?: 40, autoLoop?: false, sfx?, particles?, onCue? })`
- `step(rawDtMs)`：推进震动、闪光、飘字、缩放与补间，返回视觉用 `dt`（顿帧时为 `0`）。固定步长规则请使用原始时间，确保重播一致。
- `shake(trauma, { dirX?, dirY?, decay? })`、`shakeOffset()`、`applyShake(el?)`
- `hitstop(durationMs)`：单次冻结上限 250 ms，并带滑动窗口防死锁保护，高频连击也不会卡死。
- `setTimeScale(scale, durationMs?)`：夹限在 `[0.05, 4]`，到期按真实时间恢复为 `1`。
- `flash(el | (ratio) => void, { color?, durationMs?, opacity? })`
- `floatingText({ text, x, y, preset?: 'damage'|'crit'|'heal'|'coin'|'combo'|'info', color?, scale?, durationMs? })`：仅用 `textContent` 写入文本并复用固定 DOM 池。
- `tween({ from, to, durationMs, ease?, onUpdate, onDone?, ignoreHitstop? })`（`linear`、`outCubic`、`inOutQuad`、`outBack`、`outElastic`、`outBounce`）
- `punch(el | (scale) => void, { scale?, durationMs?, ease? })`
- `impact(opts)`、`cue(preset, overrides?)`、 `clear()`、 `setSfx(sfx)`、`setParticles(fx)`、`setReducedMotion(on)`、`destroy()`
- 飘字样式可通过 CSS 变量自定义（`JUICE_CSS_VARS`）：`--hr-juice-font`、`--hr-juice-stroke`、`--hr-juice-damage`、`--hr-juice-crit`、`--hr-juice-heal`、`--hr-juice-coin`、`--hr-juice-combo`、`--hr-juice-info`。
