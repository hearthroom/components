# ゲーム手触り・演出キット

`official/game-juice` は、数値が増減するだけの画面に確かな手触りを加えます。画面揺れ、デッドロック防止ヒットストップ、被弾フラッシュ、プール管理のフローティング数値、弾性パンチ、補間アニメーションを画像素材なしで DOM・Canvas 2D・Phaser・Three.js に組み込めます。各プリセットには対応する `official/sfx-synth` の効果音名が付いており、映像と音が同じフレームで鳴ります。

すべての演出は表現層にとどまり、`game-core` の `ctx.rng` や `game.state` には一切触れません。`prefers-reduced-motion` にも自動で追従します。

## AI への頼み方

ゲームを作るときや手触りを磨くときに、そのままコピーして使えます。

- 「`official/game-juice` と `official/particle-fx` を組み込んで、敵に当たったらヒットストップ・画面揺れ・白フラッシュ・ダメージ数値を出し、コイン獲得でスコアを弾ませてください。」
- 「このカードゲームに `official/game-juice` を入れて、無効な操作でカードを揺らし、クリティカル時は `juice.cue('crit')` で演出してください。」

## 使いどころ・使わない場面

- **使う場面**：DOM・Canvas・Phaser・Three.js ゲームに画面揺れ、ヒットストップ、フラッシュ、フローティング数値、弾性フィードバック、音との同フレーム連動を入れたいとき。
- **使わない場面**：物理演算やカメラ追従は `official/engine-phaser`／`official/engine-three`、全画面シーン遷移は `official/adv-kit`、効果音生成自体は `official/sfx-synth` を使います。

## インストール

```sh
hearthroom component add official/game-juice --dir my-game
hearthroom media manifest my-game
```

2 行目のあと、アセットマニフェストで `dist/index.mjs` に短いキー（例：`game-juice`）を付けます。

## 最小例と 4 種類のレンダラー接続

```js
const { createJuice } = await import(game.assets.url('game-juice'));

const juice = createJuice({
  container: playArea,  // フローティング数値レイヤーの親要素
  shakeTarget: host,    // 任意：applyShake() 対象の DOM 要素
  sfx,                  // 任意：official/sfx-synth（同フレーム再生）
  particles: fx,        // 任意：official/particle-fx
});

// 映像・パーティクル・効果音を同一フレームで発火
juice.cue('pickup', { x: 180, y: 220, text: '+30', punchTarget: scoreEl });
juice.cue('hurt', { x: 180, y: 220, text: 'HIT', flashTarget: playArea });
```

### 4 種類のレンダラー接続例

```js
// 1. DOM ゲーム（autoLoop: true で待機中は自動停止）
const domJuice = createJuice({ container: root, shakeTarget: boardEl, autoLoop: true, sfx });
domJuice.cue('stamp', { x: 160, y: 120, text: 'OK', punchTarget: stampBtn });

// 2. Canvas 2D ループ
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
ctx.save();
ctx.translate(off.x, off.y);
ctx.rotate((off.angleDeg * Math.PI) / 180);
drawScene(dt);
ctx.restore();

// 3. Phaser シーン update(time, delta)
const dt = juice.step(delta);
const off = juice.shakeOffset();
this.cameras.main.setScroll(off.x, off.y);
this.cameras.main.setRotation((off.angleDeg * Math.PI) / 180);
fx.step(dt); // ヒットストップ中はパーティクルも同時停止

// 4. Three.js tick(rawDtMs)
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
camera.position.set(baseX + off.x * 0.02, baseY + off.y * 0.02, baseZ);
camera.rotation.z = (off.angleDeg * Math.PI) / 180;
fx.step(dt);
```

## 内蔵プリセット（音・映像の同フレーム対応）

| プリセット名 | 演出内容 | 対応 `sfx-synth` | 対応 `particle-fx` |
|---|---|---|---|
| `hit` | 中揺れ、55 ms 停止、白フラッシュ | `hit` | `spark` |
| `crit` | 強揺れ、95 ms 停止、金フラッシュ | `crit` | `hitRing` |
| `hurt` | 強揺れ、75 ms 停止、赤フラッシュ | `hurt` | `hitRing` |
| `pickup` | 軽揺れ、金フラッシュ、獲得ポップ | `pickup` | `coinShower` |
| `comboUp` | コンボ祝福揺れ、36 ms 停止、青フラッシュ、1.55 倍パンチ | `levelUp` | `comboBurst` |
| `powerup` | キレ揺れ、40 ms 停止、青フラッシュ | `powerup` | `spark` |
| `explode` | 最大揺れ、85 ms 停止、橙フラッシュ | `explosion` | `explosion` |
| `heal` | 柔らかい緑フラッシュ、回復ポップ | `heal` | `heal` |
| `slash` | 鋭い揺れ、45 ms 停止、白フラッシュ | `slash` | `slash` |
| `stamp` | 重みある揺れ、35 ms 停止 | `stamp` | `dust` |
| `levelUp` | 祝福揺れ、金フラッシュ | `levelUp` | `confetti` |
| `victory` | 軽揺れ、金フラッシュ | `victory` | `confetti` |
| `gameover` | 強揺れ、110 ms 停止、赤フラッシュ | `gameover` | `smoke` |
| `click` | 1.12 倍弾性パンチ | `click` | — |
| `reject` | 短い揺れ、薄い赤フラッシュ | `cancel` | `dust` |

## API 概要

- `createJuice({ container?, shakeTarget?, reducedMotion?: 'auto'|boolean, maxShakePx?: 14, maxShakeDeg?: 2.5, maxHitstopMs?: 250, maxFloatingTexts?: 40, autoLoop?: false, sfx?, particles?, onCue? })`
- `step(rawDtMs)`：揺れ・フラッシュ・数値・パンチ・補間を進め、表現用 `dt`（ヒットストップ中は `0`）を返します。固定ティックのゲーム規則には生の経過時間を使ってください。
- `shake(trauma, { dirX?, dirY?, decay? })`、`shakeOffset()`、`applyShake(el?)`
- `hitstop(durationMs)`：1 回最大 250 ms、さらに 1 秒あたりの累計停止上限で連打時のデッドロックを防ぎます。
- `setTimeScale(scale, durationMs?)`：`[0.05, 4]` に収め、実時間経過後に `1` へ戻します。
- `flash(el | (ratio) => void, { color?, durationMs?, opacity? })`
- `floatingText({ text, x, y, preset?: 'damage'|'crit'|'heal'|'coin'|'combo'|'info', color?, scale?, durationMs? })`：`textContent` のみを使用し固定 DOM プールを再利用します。
- `tween({ from, to, durationMs, ease?, onUpdate, onDone?, ignoreHitstop? })`（`linear`、`outCubic`、`inOutQuad`、`outBack`、`outElastic`、`outBounce`）
- `punch(el | (scale) => void, { scale?, durationMs?, ease? })`
- `impact(opts)`、`cue(preset, overrides?)`、 `clear()`、 `setSfx(sfx)`、`setParticles(fx)`、`setReducedMotion(on)`、`destroy()`
- CSS カスタムプロパティ（`JUICE_CSS_VARS`）：`--hr-juice-font`、`--hr-juice-stroke`、`--hr-juice-damage`、`--hr-juice-crit`、`--hr-juice-heal`、`--hr-juice-coin`、`--hr-juice-combo`、`--hr-juice-info`。
