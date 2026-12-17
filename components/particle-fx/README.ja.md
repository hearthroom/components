# 素材不要 2D パーティクル

`official/particle-fx` は、DOM・Canvas 2D・Phaser・Three.js の画面上に透明な 2D キャンバスを重ね、画像ファイルなしで火花、爆発、紙吹雪、コインシャワー、衝撃波リング、斬撃、回復光、環境パーティクルを描画します。固定サイズの TypedArray プールでスマートフォンでも 60fps を保ち、各バーストプリセットは対応する `official/sfx-synth` 効果音名と結び付いています。

すべてのパーティクルは表現層だけで動き、`game-core` の `ctx.rng` や `game.state` に触れません。`prefers-reduced-motion` が有効なときは量を自動で 80% 抑え、フラッシュリングを無効にします。

## AI への頼み方

ゲーム制作や演出追加のときに、そのままコピーして使えます。

- 「`official/particle-fx` を入れて、コイン取得で `coinShower`、撃破で `explosion`、勝利画面で `confetti` を出してください。」
- 「`official/particle-fx` を `official/game-juice` と連携させてヒットストップ中に粒子も止まるようにし、背景に控えめな `ambient('snow')` を流してください。」

## 使いどころ・使わない場面

- **使う場面**：画像素材を用意せずに DOM・Canvas・Phaser・Three.js ゲームへバースト演出や環境パーティクルを入れたいとき。
- **使わない場面**：3D モデルに遮蔽される 3D 空間パーティクルは `official/engine-three`、画面揺れやヒットストップ・フローティング数値は `official/game-juice` を併用します。

## インストール

```sh
hearthroom component add official/particle-fx --dir my-game
hearthroom media manifest my-game
```

2 行目のあと、アセットマニフェストで `dist/index.mjs` に短いキー（例：`particle-fx`）を付けます。

## 最小例と接続パターン

```js
const { createParticleFx } = await import(game.assets.url('particle-fx'));

// 単体利用（既定で autoLoop: true、待機中は自動停止）
const fx = createParticleFx({ container: playArea, maxParticles: 360, dprCap: 2, sfx });
fx.burst('coinShower', 195, 320);
fx.burst('hitRing', 195, 320, { colors: ['#ff4d6d', '#ffffff'] });
const weather = fx.ambient('embers', { rate: 12 });

weather.stop();
fx.destroy();
```

### `official/game-juice` と `dt` を共有する（Canvas／Phaser／Three）

```js
const fx = createParticleFx({ container: playArea, autoLoop: false });
const juice = createJuice({ container: playArea, particles: fx, sfx });

// rAF / Phaser update(time, delta) / Three tick(rawDt) 内
const dt = juice.step(rawDtMs);
fx.step(dt); // ヒットストップ中はパーティクルも同時に静止
```

## 内蔵プリセットと `sfx-synth` 対応

| バースト名 | 見た目 | 対応 `sfx-synth` |
|---|---|---|
| `spark` | 高速に飛ぶ線と星 | `hit` |
| `explosion` | 衝撃波リング・火片・立ち上る煙 | `explosion` |
| `confetti` | 揺れながら落ちる多色の紙吹雪 | `victory` |
| `coinShower` | 上に弾ける金粒子と星 | `coin` |
| `comboBurst` | 二重ネオンリング・星芒・祝福紙片 | `levelUp` |
| `smoke` | 広がりながら昇る煙 | `explosion` |
| `hitRing` | 鋭い衝撃リングと放射火花 | `hit` |
| `dust` | 着地や移動の砂ぼこり | `step` |
| `heal` | 立ち上る緑の光点と `+` | `heal` |
| `slash` | 方向性ある斬撃ラインと閃光 | `slash` |
| `hearts` | 揺れて昇るピンクの `♥` | `powerup` |
| `snow` | 柔らかく舞う雪粒 | — |
| `embers` | 昇り続ける火の粉 | — |
| `trail` | 任意の控えめな移動トレイル粒子（既定無音） | — |

環境プリセット（`fx.ambient(preset, opts)`）：`snow`、`embers`、`dust`、`bubbles`。

内蔵シェイプ（`BurstOverrides.shape`）：`circle`、`square`、`star`、`line`、`ring`、`glyph`。

## API 概要

- `createParticleFx({ container, maxParticles?: 360, dprCap?: 2, reducedMotion?: 'auto'|boolean, autoLoop?: true, sfx? })`
- `burst(preset, x, y, overrides?)`：`container` 基準の CSS ピクセル座標 `(x, y)` に発生させ `{ spawned, sfx }` を返します。単発で無音にするには `{ sfx: false }` を渡します。
- `ambient(preset, { rate?, colors?, scale?, speed? })`：連続発生を開始し `{ stop() }` を返します。
- `step(dtMs)`：手動更新と描画（`autoLoop: false` 向け）。
- `clear()`、`pause()`、`resume()`、`resize()`、`setReducedMotion(on)`、`setSfx(sfx)`、`destroy()`。
