# パラメトリック効果音シンセ（`official/sfx-synth`）

`official/sfx-synth` は、音声ファイルや WASM を用意せずに 32 種類のゲーム向け効果音とテキストからの即時合成を提供する Web Audio ライブラリです。20 KB 未満・外部通信なしで動作し、クリック、ヒット、コイン、カードめくり、スタンプ、爆発などを多層レイヤーとフィルターで立体的に鳴らします。

## AI エージェントへの頼み方

ゲームカードを作るとき、そのまま指示に使えます。

- 「`official/sfx-synth` をゲームに組み込んで、`click`・`confirm`・`hit`・`crit`・`coin`・`victory` を鳴らし、連打時は `vary` で音程を少し揺らしてください。」
- 「`official/sfx-synth` で `cardFlip`・`stamp`・`alert` を追加し、`describe` で重厚な木槌の音を作って登録してください。」

## 使いどころと使い分け

- **向いている用途**：UI 操作、攻撃・被弾、コイン取得、カードめくり、サイコロ、魔法、スタンプ、木槌、警告などの即時フィードバック。
- **向いていない用途**：展開や AI 待機に合わせて変化し続ける BGM には `official/adaptive-music` を使います。両者は同じ `AudioContext` を共有して併用できます。

## インストールと最小例

```sh
hearthroom component add official/sfx-synth --dir my-game
hearthroom media manifest my-game
```

アセットマニフェストで `dist/index.mjs` に短いキー名（例：`sfx-synth`）を付けて読み込みます。

```js
const { createSfxSynth } = await import(game.assets.url('sfx-synth'));

const sfx = createSfxSynth({ volume: 0.85 });
stage.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

sfx.define('slimeHit', sfx.describe('wet slime hit with wooden stick', 'v1'));

game.on('coin', () => sfx.play('coin', { vary: 0.08 }));
game.on('hit', () => sfx.play('slimeHit', { vary: 0.14 }));
sdk.on('dispose', () => sfx.destroy());
```

### `official/adaptive-music` と `AudioContext` を共有する

```js
const ctx = new AudioContext();
const music = new SoundEngine(ctx, score, { wasmUrl, workletUrl });
const sfx = createSfxSynth({ audioContext: ctx, destination: music.g.sfx });
// sfx.destroy() は自身のノードだけを切り離し、共有の AudioContext は閉じません。
```

## 内蔵プリセット一覧（32 種類）

### UI・フィードバック
| プリセット名 | 用途 |
|---|---|
| `click` | ボタン押下や標準的なメニュー操作。 |
| `hover` | カーソル通過やカード選択時の軽い反応音。 |
| `confirm` | 決定、購入、ゲーム開始時の明快な 2 音確認。 |
| `cancel` | ダイアログを閉じる、または戻る操作。 |
| `error` | 入力無効や条件不足を伝える低めの拒否音。 |
| `alert` | 低体力、危機イベント、違反検知の 2 段警告音。 |
| `typewriter` | 会話の 1 文字送りやタイプライターの打鍵音。 |

### バトル・アクション
| プリセット名 | 用途 |
|---|---|
| `hit` | 通常攻撃の命中や近接ヒットの重みある打撃音。 |
| `crit` | 会心の一撃やブレイク時の金属的な強打音。 |
| `hurt` | プレイヤー被弾や罠を踏んだときのダメージ音。 |
| `slash` | 剣や刃を振るう鋭い斬撃音。 |
| `laser` | エネルギービームや SF ショットの発射音。 |
| `explosion` | 爆弾の起爆や撃破時の低音と轟音。 |
| `shield` | ガード成功やパリィ時の金属的な弾き音。 |
| `whoosh` | 回避、ダッシュ、画面切り替えの風切り音。 |

### 報酬・進行
| プリセット名 | 用途 |
|---|---|
| `coin` | コイン獲得やスコア加算の明るい 2 音チャイム。 |
| `pickup` | アイテムや素材を拾う軽快な上昇音。 |
| `powerup` | バフ獲得やチャージ完了のエネルギー上昇音。 |
| `heal` | HP 回復や状態浄化の穏やかな和音。 |
| `unlock` | 手がかり解放、図鑑登録、新ステージ開放の通知音。 |
| `levelUp` | レベルアップや目標達成の明るいアルペジオ。 |
| `victory` | ステージクリアや勝利時のファンファーレ。 |
| `gameover` | 敗北や時間切れ時の下降終止音。 |

### 移動・環境・魔法
| プリセット名 | 用途 |
|---|---|
| `jump` | ジャンプや駒の跳ね上がりを表す弾む上昇音。 |
| `step` | 足音やマス移動。連打時は `{ vary: 0.15 }` を併用します。 |
| `splash` | 着水、水しぶき、スライムの跳躍音。 |
| `magic` | 呪文詠唱、魔法発動、ワープのきらめく音。 |
| `door` | 掛け金の音に続いて木扉や宝箱が開閉する音。 |

### ボードゲーム・カード・審判
| プリセット名 | 用途 |
|---|---|
| `cardFlip` | カードを引く、めくる、スワイプする紙の音。 |
| `diceRoll` | TRPG 判定やボードゲームでサイコロが転がる連続音。 |
| `stamp` | 審査承認やチェックインのしっかりした押印音。 |
| `gavel` | オークション落札や判決時の重厚な木槌音。 |

## API 早見表

| エクスポート／メソッド | 説明 |
|---|---|
| `createSfxSynth(options?)` | シンセを作成します。オプション：`audioContext`、`destination`、`volume`（`0..1`、既定 `0.8`）、`muted`（既定 `false`）、`maxVoices`（同時発音上限、既定 `8`）。 |
| `sfx.unlock()` | 一時停止中の `AudioContext` を再開します。最初の操作イベント内で呼びます。 |
| `sfx.play(nameOrPatch, opts?)` | プリセット名、定義名、または `SfxPatch` を再生します。オプション：`volume`（`0..2`）、`pitch`（`0.25..4`）、`pan`（`-1..1`）、`vary`（`0..0.3`）、`cooldownMs`（既定 `30` ms）。 |
| `sfx.define(name, patch)` | カスタム音色を名前付きで登録・上書きします。 |
| `preset(name, seed?)` | 内蔵プリセットの複製を返します。`seed` 指定で決定的な微調整版を得られます。 |
| `describe(prompt, seed?)` | 英語・中国語の短い説明から決定的に `SfxPatch` を組み立てます。AI 呼び出しは発生しません。 |
| `mutate(patch, amount?, seed?)` | 元のオブジェクトを変更せず、変化を加えた複製（`amount` は `0..1`、既定 `0.15`）を返します。 |
| `sfx.setVolume(v)`／`sfx.setMuted(on)` | 音量とミュートを切り替えます。現在値は `sfx.volume`・`sfx.muted` で読めます。 |
| `sfx.activeVoices` | 現在再生中のボイス数です（`maxVoices` 以下に制御）。 |
| `sfx.destroy()` | 再生中ボイスを止めてノードを解放します。内部作成した `AudioContext` のみ閉じます。 |
| `PRESET_NAMES` | 32 種類すべてのプリセット名を含む読み取り専用配列です。 |

## ローカル試聴ページ

リポジトリ直下をローカル配信して `components/sfx-synth/demo/audition.html` をブラウザで開くと、32 プリセットの再生、連打時の `vary`、`describe()` の即時合成、`official/adaptive-music` との共存を確認できます。
