# 무에셋 2D 파티클 효과

`official/particle-fx`는 DOM, Canvas 2D, Phaser, Three.js 화면 위에 투명 2D 캔버스를 올려 이미지 파일 없이 불꽃, 폭발, 색종이, 코인 샤워, 충격파 링, 참격, 회복 빛, 환경 날씨를 그려 줍니다. 고정 크기 TypedArray 풀로 모바일에서도 60fps를 안정적으로 유지하며, 모든 버스트 프리셋에 `official/sfx-synth` 효과음 이름이 짝지어져 같은 프레임에 소리가 울립니다.

모든 파티클은 순수 표현 계층에서만 동작해 `game-core`의 `ctx.rng`와 `game.state`를 건드리지 않으며, `prefers-reduced-motion`이 켜져 있으면 입자 수를 자동으로 80% 줄이고 플래시 링을 끕니다.

## AI에게 요청하는 방법

게임을 만들거나 연출을 추가할 때 아래 문장을 복사해 요청해 보세요.

- "`official/particle-fx`를 설치해서 코인을 먹을 때 `coinShower`, 적이 터질 때 `explosion`, 승리 화면에 `confetti`가 터지게 해 줘."
- "`official/particle-fx`를 `official/game-juice`와 연결해서 히트스톱 동안 파티클도 멈추게 하고 배경에 잔잔한 `ambient('snow')`를 깔아 줘."

## 언제 쓰고 언제 안 쓰나요

- **쓸 때**: 스프라이트 이미지 없이 DOM, Canvas, Phaser, Three.js 게임에 폭발·수집 버스트나 배경 날씨를 넣고 싶을 때 사용해요.
- **안 쓸 때**: 3D 메시 뒤에 가려져야 하는 3D 공간 파티클은 `official/engine-three`, 화면 흔들림·히트스톱·플로팅 숫자는 `official/game-juice`와 함께 써요.

## 설치

```sh
hearthroom component add official/particle-fx --dir my-game
hearthroom media manifest my-game
```

두 번째 명령을 실행한 뒤 에셋 매니페스트에서 `dist/index.mjs`에 짧은 키(예: `particle-fx`)를 붙여 주세요.

## 최소 예제와 연결 방법

```js
const { createParticleFx } = await import(game.assets.url('particle-fx'));

// 단독 사용 (기본 autoLoop: true, 파티클이 없으면 CPU 0%로 자동 대기)
const fx = createParticleFx({ container: playArea, maxParticles: 360, dprCap: 2, sfx });
fx.burst('coinShower', 195, 320);
fx.burst('hitRing', 195, 320, { colors: ['#ff4d6d', '#ffffff'] });
const weather = fx.ambient('embers', { rate: 12 });

weather.stop();
fx.destroy();
```

### `official/game-juice`와 `dt` 공유하기 (Canvas / Phaser / Three)

```js
const fx = createParticleFx({ container: playArea, autoLoop: false });
const juice = createJuice({ container: playArea, particles: fx, sfx });

// rAF / Phaser update(time, delta) / Three tick(rawDt) 안에서:
const dt = juice.step(rawDtMs);
fx.step(dt); // 히트스톱 동안 파티클도 함께 멈춤
```

## 기본 프리셋과 `sfx-synth` 동시 프레임 매핑

| 버스트 프리셋 | 연출 | `sfx-synth` 효과음 |
|---|---|---|
| `spark` | 빠르게 퍼지는 선형 불꽃과 별 | `hit` |
| `explosion` | 충격파 링, 화염 파편, 피어오르는 연기 | `explosion` |
| `confetti` | 흔들리며 떨어지는 다색 색종이 | `victory` |
| `coinShower` | 위로 솟구치는 금빛 분수와 별빛 | `coin` |
| `comboBurst` | 이중 네온 링, 별빛, 축하 색종이 | `levelUp` |
| `smoke` | 부드럽게 퍼지며 떠오르는 연기 | `explosion` |
| `hitRing` | 빠른 충격파 링과 방사형 불꽃 | `hit` |
| `dust` | 착지·이동용 잔먼지 | `step` |
| `heal` | 떠오르는 초록 빛점과 `+` 기호 | `heal` |
| `slash` | 날카로운 방향성 참격 선과 별빛 | `slash` |
| `hearts` | 흔들리며 떠오르는 분홍 `♥` 기호 | `powerup` |
| `snow` | 부드럽게 흩날리는 눈송이 | — |
| `embers` | 천천히 떠오르는 불씨 | — |
| `trail` | 선택형 은은한 이동 잔상 입자(기본 무음) | — |

환경 프리셋(`fx.ambient(preset, opts)`): `snow`, `embers`, `dust`, `bubbles`.

내장 도형(`BurstOverrides.shape`): `circle`, `square`, `star`, `line`, `ring`, `glyph`.

## API 요약

- `createParticleFx({ container, maxParticles?: 360, dprCap?: 2, reducedMotion?: 'auto'|boolean, autoLoop?: true, sfx? })`
- `burst(preset, x, y, overrides?)`: `container` 기준 CSS 픽셀 좌표 `(x, y)`에 파티클을 생성하고 `{ spawned, sfx }`를 반환해요. 한 번만 무음으로 하려면 `{ sfx: false }`를 넘기세요.
- `ambient(preset, { rate?, colors?, scale?, speed? })`: 연속 방출을 시작하고 `{ stop() }`를 반환해요.
- `step(dtMs)`: 수동 진행 및 그리기(`autoLoop: false`와 함께 사용).
- `clear()`, `pause()`, `resume()`, `resize()`, `setReducedMotion(on)`, `setSfx(sfx)`, `destroy()`.
