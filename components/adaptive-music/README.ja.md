# プレイに合わせて変わる音楽

ゲームの進行に合わせてその場で作曲する音楽エンジンです。録音済みの曲は再生しません。カードは自分の音楽の世界を、楽譜データとして記述します。どんな層があり、どの調で、どんな動機を使うかです。そのうえで、プレイヤーがいまどの場面にいるかをエンジンに伝えます。エンジンはその記述から 1 小節ずつ曲を書き、フレーズの区切りで場面を切り替えて、3 小節のクロスフェードでつなぎます。

AI が返答を生成しているあいだは、待ち時間用の音楽を流します。返答が届くと、終止形（カデンツ。フレーズを締めくくる和音の流れ）で曲を閉じます。

音は、Rust で書かれ WebAssembly にコンパイルされた小さなシンセサイザーが、AudioWorklet の中で鳴らします。worklet や wasm が使えない場合は、通常の Web Audio による小編成の合奏に切り替わります。音の高さ、タイミング、ミックスの経路は同じです。

## 使いどころ

- プレイによって雰囲気が変わるゲーム（穏やか、緊迫、夜、ボス戦など）で、ループする曲では繰り返しが目立ったり、切り替えが唐突になったりする場合。
- AI の返答を待つ時間を、無音の空白ではなくゲームの一部として感じさせたい場合。
- 音楽のデータ量を、何 MB もの音声ファイルではなく数十 KB（シンセサイザーと楽譜）に抑えたい場合。

決まった 1 曲やいくつかの効果音だけなら、通常の音声素材を使うほうが簡単です。

## インストール

`src/` をカードの素材にコピーし、wasm をビルドします（下記参照）。そのあと、worklet と wasm を素材マニフェストに登録します。たとえば `music/synth-worklet.js` と `music/adaptive_synth.wasm` のようにします。

## ファイル

| パス | 内容 |
|---|---|
| `src/conductor.mjs` | `Conductor`：楽譜データと現在の場面から、1 小節ずつ音符を書き出します。音は出しません |
| `src/theory.mjs` | 旋法、各音度の上の和音、声部の進行 |
| `src/meter.mjs` | テストで使う音量の計測 |
| `src/runtime.mjs` | `SoundEngine`：作曲結果を Web Audio に予約します。ミックスの経路、一時停止と再開も扱います |
| `src/synth-worklet.js` | wasm を動かす AudioWorklet プロセッサー `adaptive-synth` |
| `synth/` | シンセサイザーの Rust クレート `adaptive-synth` |

wasm のビルド：

```sh
cd components/adaptive-music/synth
cargo build --release --target wasm32-unknown-unknown
# target/wasm32-unknown-unknown/release/adaptive_synth.wasm
```

## インターフェース：楽譜データ

```js
const score = {
  scene: { layer: 'calm' },              // 最初の場面。idiom と motif の既定値は 'common'
  idioms: {                              // 調、旋法、主旋律の楽器。'common' は予備として使われる
    common: { tonic: 0, mode: 'ionian', lead: 'clarinet' },
    night:  { tonic: 9, mode: 'aeolian', lead: 'violin' },
  },
  layers: {                              // 強さの段階
    calm:  { bpm: 80,  pad: 'strings', voices: 3, drums: false },
    tense: { bpm: 100, pad: 'brass',   voices: 4, drums: true, mode: 'harmonic' },
  },
  motifs: {                              // [音度（休符は null）, 長さ（四分音符単位）]
    common: [[0, 1], [2, 1], [4, 1], [null, 1]],
  },
  effects:  { pick:  { notes: [['pluck', 4, 0, 0.1, 0.8]] } },             // [楽器, 半音, 開始, 長さ, 強さ]
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true, essential: true } },
};
```

- **旋法：** `ionian`、`lydian`、`mixolydian`、`dorian`、`aeolian`、`harmonic`、`phrygian`。
  層に `mode` を書くと、その idiom の旋法より優先されます。
- **楽器：** `piano`、`strings`、`flute`、`bell`、`pluck`、`bass`、`brass`、
  `violin`、`cello`、`clarinet`、`bassoon`、`horn`、`timp`、`kick`、`snare`、`tick`。
- **場面：** 場面では `layer`、`idiom`、`motif` を指定します。`pad`（層の和音楽器より優先されます）と、`accent`（裏拍で鳴らす楽器）も指定できます。
- **効果音と合図音：** 効果音の経路で鳴ります。
  - 含まれる 3 度の音は、現在の旋法に合わせて変わります。
  - `duck` を付けると、音楽の音量が約 2 秒下がります。
  - 「音を控えめにする」設定がオンのときは、`essential` が付いたものだけが鳴ります。

## 最小の例：カードへの組み込み

`src/` とビルドした wasm を、カードの素材にコピーします。そのうえで次のように書きます。

```js
import { SoundEngine } from './music/runtime.mjs';

let engine = null;
// ブラウザーはユーザー操作のあとでしか音を出せないので、操作の中で AudioContext を作る。
async function startMusic() {
  const ctx = new AudioContext();
  engine = new SoundEngine(ctx, score, {
    workletUrl: game.assets.url('music/synth-worklet.js'),
    wasmUrl: game.assets.url('music/adaptive_synth.wasm'),
  });
  await engine.init();      // worklet や wasm が失敗したら Web Audio に切り替える
  await engine.start();
}

// ゲームに合わせる。変化は次のフレーズの区切りで反映される。
game.on('state:change', () => engine?.update({ layer: game.state.danger ? 'tense' : 'calm' }));
// 1 回だけ鳴らす合図音。
engine?.effect('pick', { pan: -0.3, intensity: 0.8 });
// プレイヤーの設定。どれも 0 から 1。
engine?.set({ master: 0.8, music: 0.5, sfx: 0.7, reduced: false });

sdk.on('stage:close', () => engine?.pause());
sdk.on('dispose', () => engine?.dispose());
```

`engine.state()` は、どちらのシンセサイザーで鳴っているか（`wasm` または `webaudio`）、現在の段階と層、読み込みエラーの有無を返します。

## インターフェース：AI を待つあいだ

ホストの生成段階をエンジンに渡します。

```js
sdk.on('generation:phase', ({ phase }) => engine?.generation(phase));
engine?.generation(sdk.generation?.get().phase ?? 'idle');
```

`preparing`、`summarizing`、`thinking`、`writing` の 4 つの段階は、待ち時間として扱います。

| 待ち時間 | 音楽の変化 |
|---|---|
| 待ち始めから | フレーズが IV–ii–IV–V の進行に変わります |
| 15 秒後 | 旋律が半分の速さになり、小さな刻みが拍を保ちます |
| 40 秒後 | 持続低音（ペダル）に落ち着きます |
| 64 秒後 | 持続低音が、主音の上の掛留和音（解決しないまま問いかけを残す和音）に変わります |

段階が `idle` に戻ると、続く 2 小節で V–I を鳴らし、返答が終止形の上に届くようにします。

## 制限

- ページが非表示になると一時停止し、再び表示されると再開します。全体の音量が 0 のとき、または音楽と効果音の両方が 0 のときも一時停止します。
- 負荷が高いときは、worklet が一度だけ、品質を落とした軽いシンセサイザーに切り替えます。
- `dispose()` は、渡された AudioContext を閉じます。
