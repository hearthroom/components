# 随玩法变化的音乐

这个音乐引擎边玩边作曲，不播放预先录好的曲目。卡片用乐谱数据描述自己的音乐世界：有哪些层级、调性和动机；再告诉引擎玩家当前处在哪个场景。引擎根据这份描述逐小节生成音乐，在乐句交界处切换场景，用三小节的交叉淡化衔接。

AI 生成回复时，引擎会演奏等待音乐；回复到达后，用终止式（乐句收尾的和弦）收束。

声音来自一个用 Rust 编写、编译为 WebAssembly、运行在 AudioWorklet 中的小型合成器。没有 worklet 或 wasm 时，改用普通 Web Audio 的小编制合奏，音高、节奏和混音链路都保持一致。

## 适用场景

- 游戏的氛围会随玩法变化（平静、紧张、夜晚、Boss 战），循环播放的曲目会明显重复，或者切换得很突兀。
- 希望等待 AI 回复的时间也像游戏的一部分，而不是一片冷场。
- 希望音乐只占几十 KB（合成器加上你的乐谱），而不是几 MB 的音频文件。

只需要一首固定曲目或几个音效时，直接用音频素材更简单。

## 安装

把 `src/` 复制到卡片的素材里，再编译 wasm（见下文）。然后把 worklet 和 wasm 加入素材清单，例如 `music/synth-worklet.js` 和 `music/adaptive_synth.wasm`。

## 文件

| 路径 | 内容 |
|---|---|
| `src/conductor.mjs` | `Conductor`：根据乐谱数据和当前场景生成逐小节的音符，本身不发声 |
| `src/theory.mjs` | 调式、各音级上的和弦、声部进行 |
| `src/meter.mjs` | 测试用的响度测量 |
| `src/runtime.mjs` | `SoundEngine`：把作曲结果调度到 Web Audio，包括混音链路、暂停和恢复 |
| `src/synth-worklet.js` | 承载 wasm 的 AudioWorklet 处理器 `adaptive-synth` |
| `synth/` | 合成器的 Rust crate `adaptive-synth` |

编译 wasm：

```sh
cd components/adaptive-music/synth
cargo build --release --target wasm32-unknown-unknown
# target/wasm32-unknown-unknown/release/adaptive_synth.wasm
```

## 接口：乐谱数据

```js
const score = {
  scene: { layer: 'calm' },              // 开场的场景；idiom 和 motif 默认为 'common'
  idioms: {                              // 调性、调式和主旋律乐器；找不到时回落到 'common'
    common: { tonic: 0, mode: 'ionian', lead: 'clarinet' },
    night:  { tonic: 9, mode: 'aeolian', lead: 'violin' },
  },
  layers: {                              // 强度层级
    calm:  { bpm: 80,  pad: 'strings', voices: 3, drums: false },
    tense: { bpm: 100, pad: 'brass',   voices: 4, drums: true, mode: 'harmonic' },
  },
  motifs: {                              // [音级，null 表示休止；时值，以四分音符计]
    common: [[0, 1], [2, 1], [4, 1], [null, 1]],
  },
  effects:  { pick:  { notes: [['pluck', 4, 0, 0.1, 0.8]] } },             // [乐器, 半音, 起始, 时值, 力度]
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true, essential: true } },
};
```

- **调式**：`ionian`、`lydian`、`mixolydian`、`dorian`、`aeolian`、`harmonic`、`phrygian`。层级里写了 `mode`，会覆盖对应 idiom 的调式。
- **乐器**：`piano`、`strings`、`flute`、`bell`、`pluck`、`bass`、`brass`、`violin`、`cello`、`clarinet`、`bassoon`、`horn`、`timp`、`kick`、`snare`、`tick`。
- **场景**：指定 `layer`、`idiom` 和 `motif`；还可以设置 `pad`（覆盖层级的铺底乐器）和 `accent`（反拍上的点缀乐器）。
- **音效和提示音**：走音效总线。
  - 其中的三度音跟随当前调式。
  - `duck` 会让音乐压低约两秒。
  - 开启“减少音效”时，只播放标记了 `essential` 的音效。

## 最小示例：接入卡片

把 `src/` 和编译好的 wasm 一起放进卡片素材，然后：

```js
import { SoundEngine } from './music/runtime.mjs';

let engine = null;
// 浏览器只允许在用户操作之后发声，所以要在用户操作的回调里创建 AudioContext。
async function startMusic() {
  const ctx = new AudioContext();
  engine = new SoundEngine(ctx, score, {
    workletUrl: game.assets.url('music/synth-worklet.js'),
    wasmUrl: game.assets.url('music/adaptive_synth.wasm'),
  });
  await engine.init();      // worklet 或 wasm 加载失败时自动改用 Web Audio
  await engine.start();
}

// 跟随游戏：变化会在下一个乐句交界处生效。
game.on('state:change', () => engine?.update({ layer: game.state.danger ? 'tense' : 'calm' }));
// 一次性提示音。
engine?.effect('pick', { pan: -0.3, intensity: 0.8 });
// 玩家设置，每项取值 0 到 1。
engine?.set({ master: 0.8, music: 0.5, sfx: 0.7, reduced: false });

sdk.on('stage:close', () => engine?.pause());
sdk.on('dispose', () => engine?.dispose());
```

`engine.state()` 会报告当前使用的合成器（`wasm` 或 `webaudio`）、当前阶段和层级，以及加载错误。

## 接口：等待 AI 时的音乐

把平台的生成阶段传给引擎：

```js
sdk.on('generation:phase', ({ phase }) => engine?.generation(phase));
engine?.generation(sdk.generation?.get().phase ?? 'idle');
```

`preparing`、`summarizing`、`thinking`、`writing` 这四个阶段视为等待。

| 已等待时间 | 音乐的变化 |
|---|---|
| 一开始 | 乐句转为 IV–ii–IV–V 的和弦进行 |
| 15 秒后 | 旋律放慢到一半速度，加入轻柔的节拍声 |
| 40 秒后 | 音乐落到持续低音上 |
| 64 秒后 | 持续低音变成主音上的挂留和弦（悬而未决的和弦） |

阶段回到 `idle` 时，接下来两小节演奏 V–I，让回复正好落在终止式上。

## 限制

- 页面隐藏时引擎暂停，重新显示时恢复。总音量为 0，或音乐和音效都为 0 时也会暂停。
- 负载过高时，worklet 会降级一次，改用质量较低的合成方式。
- `dispose()` 会关闭传入的 AudioContext。
