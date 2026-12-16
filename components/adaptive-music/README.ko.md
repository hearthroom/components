# 플레이에 따라 바뀌는 음악

게임이 진행되는 동안 곡을 써 나가는 음악 엔진이에요. 미리 녹음한 트랙을 재생하지 않아요. 카드는 자기 음악 세계를 악보 데이터로 적어요. 어떤 레이어와 조성, 모티프가 있는지를요. 그다음 플레이어가 지금 어느 장면에 있는지 엔진에 알려 줘요. 엔진은 이 설명을 바탕으로 한 마디씩 곡을 쓰고, 악구가 끝나는 지점에서 세 마디에 걸친 크로스페이드로 장면을 바꿔요.

AI가 답을 생성하는 동안에는 기다림의 음악을 연주해요. 답이 도착하면 종지(악구를 마무리하는 화음 진행)로 곡을 맺어요.

소리는 Rust로 작성해 WebAssembly로 컴파일하고 AudioWorklet에서 실행하는 작은 신시사이저가 내요. worklet이나 wasm을 쓸 수 없으면, 음높이와 타이밍, 믹스 구성이 같은 일반 Web Audio 합주로 연주해요.

## 언제 쓰나요

- 플레이에 따라 분위기가 바뀌는 게임일 때(평온, 긴장, 밤, 보스전). 반복 재생하는 트랙은 같은 부분이 되풀이되거나 갑자기 끊기기 쉬워요.
- AI를 기다리는 시간도 아무 소리 없는 공백이 아니라 게임의 일부처럼 느껴지게 하고 싶을 때
- 음악 용량을 몇 MB짜리 오디오가 아니라 수십 KB(신시사이저와 악보)로 줄이고 싶을 때

고정된 곡 하나나 효과음 몇 개만 필요하다면 일반 오디오 에셋이 더 간단해요.

## 설치

`src/`를 카드의 에셋으로 복사하고 wasm을 빌드하세요(아래 참고). 그다음 worklet과 wasm을 에셋 매니페스트에 넣으세요. 예를 들어 `music/synth-worklet.js`와 `music/adaptive_synth.wasm`으로요.

## 파일

| 경로 | 내용 |
|---|---|
| `src/conductor.mjs` | `Conductor`: 악보 데이터와 현재 장면을 마디 단위의 음표로 바꿔요. 소리는 내지 않아요. |
| `src/theory.mjs` | 선법, 음계의 각 음 위에 쌓는 화음, 성부 진행 |
| `src/meter.mjs` | 테스트에서 쓰는 음량 측정 |
| `src/runtime.mjs` | `SoundEngine`: 작곡 결과를 Web Audio에 예약하고, 믹스 구성과 일시 정지, 재개를 맡아요. |
| `src/synth-worklet.js` | wasm을 실행하는 AudioWorklet 프로세서 `adaptive-synth` |
| `synth/` | 신시사이저 Rust 크레이트 `adaptive-synth` |

wasm 빌드:

```sh
cd components/adaptive-music/synth
cargo build --release --target wasm32-unknown-unknown
# target/wasm32-unknown-unknown/release/adaptive_synth.wasm
```

## 인터페이스: 악보 데이터

```js
const score = {
  scene: { layer: 'calm' },              // 첫 장면. idiom과 motif의 기본값은 'common'
  idioms: {                              // 조성, 선법, 주선율 악기. 'common'은 다른 값이 없을 때 쓰여요
    common: { tonic: 0, mode: 'ionian', lead: 'clarinet' },
    night:  { tonic: 9, mode: 'aeolian', lead: 'violin' },
  },
  layers: {                              // 강도 단계
    calm:  { bpm: 80,  pad: 'strings', voices: 3, drums: false },
    tense: { bpm: 100, pad: 'brass',   voices: 4, drums: true, mode: 'harmonic' },
  },
  motifs: {                              // [음계의 몇 번째 음, 쉼표는 null / 길이, 4분음표 단위]
    common: [[0, 1], [2, 1], [4, 1], [null, 1]],
  },
  effects:  { pick:  { notes: [['pluck', 4, 0, 0.1, 0.8]] } },             // [악기, 반음, 시작, 길이, 세기]
  stingers: { alarm: { notes: [['horn', 0, 0, 0.3, 0.5]], duck: true, essential: true } },
};
```

- **선법:** `ionian`, `lydian`, `mixolydian`, `dorian`, `aeolian`, `harmonic`, `phrygian`.
  레이어에 `mode`가 있으면 해당 idiom의 선법 대신 그 값을 써요.
- **악기:** `piano`, `strings`, `flute`, `bell`, `pluck`, `bass`, `brass`,
  `violin`, `cello`, `clarinet`, `bassoon`, `horn`, `timp`, `kick`, `snare`, `tick`.
- **장면:** 장면은 `layer`, `idiom`, `motif`를 지정해요. 레이어의 패드 악기 대신 쓸 `pad`와, 엇박에 넣을 악기 `accent`도 정할 수 있어요.
- **효과음과 스팅어(짧은 강조음):** 효과음 버스로 재생돼요.
  - 그 안의 3도 음은 현재 선법을 따라가요.
  - `duck`을 쓰면 음악 소리가 2초쯤 줄어들어요.
  - '소리 줄이기'가 켜져 있으면 `essential`로 표시한 신호음만 재생돼요.

## 최소 예제: 카드에 연결하기

`src/`와 빌드한 wasm을 카드의 에셋으로 복사한 뒤 다음처럼 연결하세요.

```js
import { SoundEngine } from './music/runtime.mjs';

let engine = null;
// 브라우저는 사용자 조작이 있어야 소리를 낼 수 있어요. 그래서 조작 안에서 AudioContext를 만들어요.
async function startMusic() {
  const ctx = new AudioContext();
  engine = new SoundEngine(ctx, score, {
    workletUrl: game.assets.url('music/synth-worklet.js'),
    wasmUrl: game.assets.url('music/adaptive_synth.wasm'),
  });
  await engine.init();      // worklet이나 wasm이 실패하면 Web Audio로 전환해요
  await engine.start();
}

// 게임을 따라가요. 변화는 다음 악구가 끝나는 지점에서 적용돼요.
game.on('state:change', () => engine?.update({ layer: game.state.danger ? 'tense' : 'calm' }));
// 한 번 울리는 신호음.
engine?.effect('pick', { pan: -0.3, intensity: 0.8 });
// 플레이어 설정. 각각 0부터 1까지예요.
engine?.set({ master: 0.8, music: 0.5, sfx: 0.7, reduced: false });

sdk.on('stage:close', () => engine?.pause());
sdk.on('dispose', () => engine?.dispose());
```

`engine.state()`는 지금 어떤 신시사이저로 연주하는지(`wasm` 또는 `webaudio`), 현재 단계와 레이어, 불러오기 오류가 있었는지를 알려 줘요.

## 인터페이스: AI를 기다리는 동안

호스트의 생성 단계를 엔진에 넘기세요.

```js
sdk.on('generation:phase', ({ phase }) => engine?.generation(phase));
engine?.generation(sdk.generation?.get().phase ?? 'idle');
```

`preparing`, `summarizing`, `thinking`, `writing` 단계는 기다리는 중으로 봐요.

| 기다린 시간 | 음악의 변화 |
|---|---|
| 처음부터 | 악구가 IV–ii–IV–V 진행으로 바뀌어요. |
| 15초 뒤 | 선율이 절반 속도로 느려지고, 작은 틱 소리가 박자를 지켜요. |
| 40초 뒤 | 음악이 페달음(길게 이어지는 저음) 위에 가라앉아요. |
| 64초 뒤 | 페달음이 으뜸음 위의 서스펜디드 코드(결론을 미룬 채 열려 있는 화음)로 바뀌어요. |

단계가 `idle`로 돌아오면 다음 두 마디에서 V–I를 연주해서, 답이 종지에 맞춰 도착해요.

## 제한

- 엔진은 페이지가 숨겨지면 일시 정지하고, 다시 보이면 재개해요. 전체 음량이 0이거나, 음악과 효과음이 모두 0일 때도 일시 정지해요.
- 부하가 크면 worklet이 품질이 낮은 신시사이저로 한 번 전환해요.
- `dispose()`는 넘겨받은 AudioContext를 닫아요.
