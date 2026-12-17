# 零素材 2D 粒子特效

`official/particle-fx` 在任意 DOM、Canvas 2D、Phaser 或 Three.js 画面上叠加一层透明粒子画布，无需准备贴图即可喷出火花、爆炸、彩带、金币雨、冲击波环、刀光、治疗光点与环境天气。底层采用固定大小的 TypedArray 对象池，手机端也能稳跑 60fps；每组爆裂预设都对应 `official/sfx-synth` 音效名，实现声画同帧触发。

所有粒子只运行在表现层，不会读写 `game-core` 的 `ctx.rng` 与 `game.state`；检测到 `prefers-reduced-motion` 时会自动将粒子数降至两成并停用闪光环。

## 怎么跟 AI 许愿用上它

做卡或补特效时，可以直接复制下面任一句发给 AI：

- 「帮我的游戏装上 `official/particle-fx`，吃金币喷 `coinShower`，怪物炸掉喷 `explosion`，通关画面撒 `confetti` 彩带。」
- 「把 `official/particle-fx` 和 `official/game-juice` 接在一起，顿帧时粒子同步停住，背景加上柔和的 `ambient('snow')`。」

## 什么时候用／什么时候不用

- **适合用**：DOM、Canvas、Phaser 或 Three.js 游戏想加爆裂特效或环境粒子，又不想找贴图素材时。
- **不用装**：需要被 3D 模型遮挡的 3D 空间贴图粒子请用 `official/engine-three`，画面震动、顿帧与飘字请搭配 `official/game-juice`。

## 安装

```sh
hearthroom component add official/particle-fx --dir my-game
hearthroom media manifest my-game
```

执行第二行后，在素材清单里为 `dist/index.mjs` 取一个短键名（例如 `particle-fx`）。

## 最小示例与接线方式

```js
const { createParticleFx } = await import(game.assets.url('particle-fx'));

// 独立使用（默认 autoLoop: true，没有粒子时自动休眠）
const fx = createParticleFx({ container: playArea, maxParticles: 360, dprCap: 2, sfx });
fx.burst('coinShower', 195, 320);
fx.burst('hitRing', 195, 320, { colors: ['#ff4d6d', '#ffffff'] });
const weather = fx.ambient('embers', { rate: 12 });

// 停止环境粒子或卸载清理：
weather.stop();
fx.destroy();
```

### 与 `official/game-juice` 共用顿帧 `dt`（Canvas／Phaser／Three）

```js
const fx = createParticleFx({ container: playArea, autoLoop: false });
const juice = createJuice({ container: playArea, particles: fx, sfx });

// 在 rAF / Phaser update(time, delta) / Three tick(rawDt) 中：
const dt = juice.step(rawDtMs);
fx.step(dt); // 顿帧时粒子同步停在空中
```

## 内置预设与同帧 `sfx-synth` 对照表

| 爆裂预设 | 画面效果 | 对应 `sfx-synth` 音效 |
|---|---|---|
| `spark` | 高速放射光线与星芒 | `hit` |
| `explosion` | 扩张冲击波环、火焰碎片与上升烟尘 | `explosion` |
| `confetti` | 多色旋转彩带与飘落摆动 | `victory` |
| `coinShower` | 向上喷发的金币光点与星芒 | `coin` |
| `comboBurst` | 双层霓虹庆祝环、大星芒与彩片四射 | `levelUp` |
| `smoke` | 膨胀缓升的柔和烟雾 | `explosion` |
| `hitRing` | 高速打击冲击环与放射火花 | `hit` |
| `dust` | 落地与移动用的轻烟尘 | `step` |
| `heal` | 上升翠绿光点与 `+` 符号 | `heal` |
| `slash` | 集中斜向刀光线条与锐利星芒 | `slash` |
| `hearts` | 轻摆上升的粉红 `♥` 符号 | `powerup` |
| `snow` | 柔和飘落雪点 | — |
| `embers` | 缓缓升起的暖色余烬 | — |
| `trail` | 可选淡尾迹光点（移动推进用，默认静音） | — |

环境持续粒子（`fx.ambient(preset, opts)`）：`snow`、`embers`、`dust`、`bubbles`。

零素材形状（`BurstOverrides.shape`）：`circle`、`square`、`star`、`line`、`ring`、`glyph`。

## API 速查

- `createParticleFx({ container, maxParticles?: 360, dprCap?: 2, reducedMotion?: 'auto'|boolean, autoLoop?: true, sfx? })`
- `burst(preset, x, y, overrides?)`：在相对 `container` 的 CSS 像素坐标 `(x, y)` 喷发粒子，返回 `{ spawned, sfx }`；传 `{ sfx: false }` 可单次静音。
- `ambient(preset, { rate?, colors?, scale?, speed? })`：启动持续环境发射器，返回 `{ stop() }`。
- `step(dtMs)`：手动推进与重绘（配合 `autoLoop: false`）。
- `clear()`、`pause()`、`resume()`、`resize()`、`setReducedMotion(on)`、`setSfx(sfx)`、`destroy()`。
