# 隨玩法變化的音樂

邊玩邊作曲的音樂引擎，不播放錄好的曲子。卡片用樂譜資料描述自己的音樂世界：有哪些層次、調性與動機；再告訴引擎玩家現在處在哪個場景。引擎依這份描述一小節一小節地寫，在樂句交界換場景，用三小節淡入淡出銜接。

AI 生成回覆的時候，它會奏等待的音樂；回覆一到，用終止式（樂句收尾的和弦）收尾。

聲音來自一個用 Rust 寫、編成 WebAssembly、跑在 AudioWorklet 裡的小型合成器。沒有 worklet 或 wasm 時，改用一般 Web Audio 的小編制合奏，音高、節奏與混音路徑都相同。

## 什麼時候用

- 遊戲的氣氛會隨玩法變化（平靜、緊張、夜晚、頭目戰），循環播放的曲子會重複得很明顯，或切換得很突兀。
- 想讓等 AI 回覆的時間也像遊戲的一部分，而不是一片空白。
- 想讓音樂只佔幾十 KB（合成器加上你的樂譜），而不是好幾 MB 的音檔。

只需要一首固定的曲子或幾個音效的話，直接用音檔比較簡單。

## 安裝

把 `src/` 複製到卡片的素材裡，再編譯 wasm（見下方），然後把 worklet 與 wasm 列進素材清單，例如 `music/synth-worklet.js` 和 `music/adaptive_synth.wasm`。

## 檔案

| 路徑 | 內容 |
|---|---|
| `src/conductor.mjs` | `Conductor`：把樂譜資料與目前場景寫成一小節一小節的音符，不發聲 |
| `src/theory.mjs` | 調式、各音級上的和弦、聲部進行 |
| `src/meter.mjs` | 測試用的響度量測 |
| `src/runtime.mjs` | `SoundEngine`：把作曲結果排進 Web Audio，含混音路徑、暫停與恢復 |
| `src/synth-worklet.js` | 承載 wasm 的 AudioWorklet 處理器 `adaptive-synth` |
| `synth/` | 合成器的 Rust 專案 `adaptive-synth` |

編譯 wasm：

```sh
cd components/adaptive-music/synth
cargo build --release --target wasm32-unknown-unknown
# target/wasm32-unknown-unknown/release/adaptive_synth.wasm
```

## 介面：樂譜資料

```js
const score = {
  scene: { layer: 'calm' },              // 開場的場景；idiom 與 motif 預設是 'common'
  idioms: {                              // 調性、調式與主旋律樂器；'common' 是備用
    common: { tonic: 0, mode: 'ionian', lead: 'clarinet' },
    night:  { tonic: 9, mode: 'aeolian', lead: 'violin' },
  },
  layers: {                              // 強度層次
    calm:  { bpm: 80,  pad: 'strings', voices: 3, drums: false },
    tense: { bpm: 100, pad: 'brass',   voices: 4, drums: true, mode: 'harmonic' },
  },
  motifs: {                              // [音級，null 代表休止；長度，以四分音符計]
    common: [[0, 1], [2, 1], [4, 1], [null, 1]],
  },
  effects:  { pick:  { notes: [['pluck', 4, 0, 0.1, 0.8]] } },             // [樂器, 半音, 開始, 長度, 力度]
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true, essential: true } },
};
```

- **調式**：`ionian`、`lydian`、`mixolydian`、`dorian`、`aeolian`、`harmonic`、`phrygian`。層次裡寫了 `mode`，就蓋過該 idiom 的調式。
- **樂器**：`piano`、`strings`、`flute`、`bell`、`pluck`、`bass`、`brass`、`violin`、`cello`、`clarinet`、`bassoon`、`horn`、`timp`、`kick`、`snare`、`tick`。
- **場景**：指定 `layer`、`idiom`、`motif`；也可以設 `pad`（蓋過層次的和聲樂器）和 `accent`（反拍的點綴樂器）。
- **音效與提示音**：走音效聲道。
  - 其中的三度音會跟著目前的調式走。
  - `duck` 會讓音樂壓低約兩秒。
  - 開啟「減少音效」時，只播標了 `essential` 的。

## 最小範例：接進卡片

把 `src/` 和編好的 wasm 一起放進卡片素材，然後：

```js
import { SoundEngine } from './music/runtime.mjs';

let engine = null;
// 瀏覽器只允許在使用者操作之後發聲，所以在點擊裡建立 AudioContext。
async function startMusic() {
  const ctx = new AudioContext();
  engine = new SoundEngine(ctx, score, {
    workletUrl: game.assets.url('music/synth-worklet.js'),
    wasmUrl: game.assets.url('music/adaptive_synth.wasm'),
  });
  await engine.init();      // worklet 或 wasm 失敗時自動改用 Web Audio
  await engine.start();
}

// 跟著遊戲走：變化會在下一個樂句交界生效。
game.on('state:change', () => engine?.update({ layer: game.state.danger ? 'tense' : 'calm' }));
// 單次提示音。
engine?.effect('pick', { pan: -0.3, intensity: 0.8 });
// 玩家設定，各項 0 到 1。
engine?.set({ master: 0.8, music: 0.5, sfx: 0.7, reduced: false });

sdk.on('stage:close', () => engine?.pause());
sdk.on('dispose', () => engine?.dispose());
```

`engine.state()` 會回報目前用的是哪種合成器（`wasm` 或 `webaudio`）、目前的階段與層次，以及載入錯誤。

## 介面：等待 AI 的音樂

把平台的生成階段交給引擎：

```js
sdk.on('generation:phase', ({ phase }) => engine?.generation(phase));
engine?.generation(sdk.generation?.get().phase ?? 'idle');
```

`preparing`、`summarizing`、`thinking`、`writing` 這四個階段算是在等待。

| 已等待 | 音樂的變化 |
|---|---|
| 一開始 | 樂句轉成 IV–ii–IV–V 的行進 |
| 15 秒後 | 旋律放慢一半，加上輕輕的拍點 |
| 40 秒後 | 收進持續低音 |
| 64 秒後 | 持續低音轉成主音上的掛留和弦（懸而未決的和弦） |

階段回到 `idle` 時，接下來兩小節奏 V–I，讓回覆落在終止式上。

## 限制

- 頁面隱藏時暫停，回來時恢復；總音量為 0，或音樂與音效都是 0 時也會暫停。
- 負載太重時，worklet 會改用一次較省力的合成品質。
- `dispose()` 會關掉傳進來的 AudioContext。
