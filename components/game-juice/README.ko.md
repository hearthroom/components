# 게임 타격감·연출 키트

`official/game-juice`는 숫자만 바뀌는 화면에 묵직한 타격감을 더해 줍니다. 화면 흔들림, 데드락 방지 히트스톱, 피격 플래시, 풀링된 플로팅 텍스트, 탄성 펀치, 트윈 보간을 이미지 에셋 없이 DOM·Canvas 2D·Phaser·Three.js 게임에 바로 붙일 수 있어요. 모든 프리셋에 `official/sfx-synth` 효과음 이름이 짝지어져 화면과 소리가 같은 프레임에 울립니다.

모든 연출은 순수 표현 계층에서만 동작해 `game-core`의 `ctx.rng`와 `game.state`를 건드리지 않으며, `prefers-reduced-motion` 설정도 자동으로 따릅니다.

## AI에게 요청하는 방법

게임을 만들거나 타격감을 다듬을 때 아래 문장을 복사해 그대로 요청해 보세요.

- "`official/game-juice`랑 `official/particle-fx`를 설치해서 적을 맞힐 때 히트스톱, 화면 흔들림, 흰 플래시, 데미지 플로팅 텍스트가 뜨게 해 주고 코인을 먹으면 점수가 통통 튀게 해 줘."
- "이 카드 게임에 `official/game-juice`를 연결해서 잘못된 입력이면 카드가 흔들리고 치명타는 `juice.cue('crit')`로 터지게 만들어 줘."

## 언제 쓰고 언제 안 쓰나요

- **쓸 때**: DOM, Canvas, Phaser, Three.js 게임에 화면 흔들림, 히트스톱, 플래시, 플로팅 숫자, 탄성 버튼, 동시 프레임 음향 연출이 필요할 때 사용해요.
- **안 쓸 때**: 물리·카메라 추적은 `official/engine-phaser`나 `official/engine-three`, 전체 화면 전환은 `official/adv-kit`, 효과음 합성은 `official/sfx-synth`를 사용해요.

## 설치

```sh
hearthroom component add official/game-juice --dir my-game
hearthroom media manifest my-game
```

두 번째 명령을 실행한 뒤 에셋 매니페스트에서 `dist/index.mjs`에 짧은 키(예: `game-juice`)를 붙여 주세요.

## 최소 예제와 4종 렌더러 연결

```js
const { createJuice } = await import(game.assets.url('game-juice'));

const juice = createJuice({
  container: playArea,  // 플로팅 텍스트 레이어를 붙일 컨테이너
  shakeTarget: host,    // 선택: applyShake() 대상 DOM 요소
  sfx,                  // 선택: official/sfx-synth(동시 프레임 재생)
  particles: fx,        // 선택: official/particle-fx
});

// 한 줄로 화면·파티클·효과음을 같은 프레임에 실행해요.
juice.cue('pickup', { x: 180, y: 220, text: '+30', punchTarget: scoreEl });
juice.cue('hurt', { x: 180, y: 220, text: '충돌', flashTarget: playArea });
```

### 렌더러별 연결 방법

```js
// 1. DOM 게임 (autoLoop: true를 켜면 유휴 시 자동으로 멈춤)
const domJuice = createJuice({ container: root, shakeTarget: boardEl, autoLoop: true, sfx });
domJuice.cue('stamp', { x: 160, y: 120, text: '승인', punchTarget: stampBtn });

// 2. Canvas 2D 루프
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
ctx.save();
ctx.translate(off.x, off.y);
ctx.rotate((off.angleDeg * Math.PI) / 180);
drawScene(dt);
ctx.restore();

// 3. Phaser 씬 update(time, delta)
const dt = juice.step(delta);
const off = juice.shakeOffset();
this.cameras.main.setScroll(off.x, off.y);
this.cameras.main.setRotation((off.angleDeg * Math.PI) / 180);
fx.step(dt); // 히트스톱 동안 파티클도 함께 멈춤

// 4. Three.js tick(rawDtMs)
const dt = juice.step(rawDtMs);
const off = juice.shakeOffset();
camera.position.set(baseX + off.x * 0.02, baseY + off.y * 0.02, baseZ);
camera.rotation.z = (off.angleDeg * Math.PI) / 180;
fx.step(dt);
```

## 기본 프리셋(동시 프레임 음향 매핑)

| 프리셋 | 화면 연출 | `sfx-synth` 효과음 | `particle-fx` 버스트 |
|---|---|---|---|
| `hit` | 중간 흔들림, 55 ms 정지, 흰 플래시 | `hit` | `spark` |
| `crit` | 강한 흔들림, 95 ms 정지, 금빛 플래시 | `crit` | `hitRing` |
| `hurt` | 강한 흔들림, 75 ms 정지, 붉은 플래시 | `hurt` | `hitRing` |
| `pickup` | 가벼운 흔들림, 금빛 플래시, 점수 팝 | `pickup` | `coinShower` |
| `comboUp` | 콤보 축하 흔들림, 36 ms 정지, 시안 플래시, 1.55배 배지 펀치 | `levelUp` | `comboBurst` |
| `powerup` | 경쾌한 흔들림, 40 ms 정지, 시안 플래시 | `powerup` | `spark` |
| `explode` | 최대 흔들림, 85 ms 정지, 주황 플래시 | `explosion` | `explosion` |
| `heal` | 부드러운 초록 플래시, 회복 팝 | `heal` | `heal` |
| `slash` | 날카로운 흔들림, 45 ms 정지, 플래시 | `slash` | `slash` |
| `stamp` | 묵직한 도장 흔들림, 35 ms 정지 | `stamp` | `dust` |
| `levelUp` | 축하 흔들림, 금빛 플래시 | `levelUp` | `confetti` |
| `victory` | 가벼운 흔들림, 금빛 플래시 | `victory` | `confetti` |
| `gameover` | 강한 흔들림, 110 ms 정지, 붉은 플래시 | `gameover` | `smoke` |
| `click` | 1.12배 탄성 펀치 | `click` | — |
| `reject` | 짧은 흔들림, 옅은 붉은 플래시 | `cancel` | `dust` |

## API 요약

- `createJuice({ container?, shakeTarget?, reducedMotion?: 'auto'|boolean, maxShakePx?: 14, maxShakeDeg?: 2.5, maxHitstopMs?: 250, maxFloatingTexts?: 40, autoLoop?: false, sfx?, particles?, onCue? })`
- `step(rawDtMs)`: 흔들림, 플래시, 플로팅 텍스트, 펀치, 트윈을 진행하고 표현용 `dt`(히트스톱 중에는 `0`)를 반환해요. 고정 틱 규칙에는 원본 시간을 써서 리플레이 일관성을 지켜 주세요.
- `shake(trauma, { dirX?, dirY?, decay? })`, `shakeOffset()`, `applyShake(el?)`
- `hitstop(durationMs)`: 1회 최대 250 ms로 제한하고 초당 누적 정지 예산을 두어 연타해도 멈추지 않아요.
- `setTimeScale(scale, durationMs?)`: `[0.05, 4]` 범위로 제한하고 실제 시간 경과 뒤 `1`로 복구해요.
- `flash(el | (ratio) => void, { color?, durationMs?, opacity? })`
- `floatingText({ text, x, y, preset?: 'damage'|'crit'|'heal'|'coin'|'combo'|'info', color?, scale?, durationMs? })`: `textContent`만 쓰고 고정 DOM 풀을 재사용해요.
- `tween({ from, to, durationMs, ease?, onUpdate, onDone?, ignoreHitstop? })` (`linear`, `outCubic`, `inOutQuad`, `outBack`, `outElastic`, `outBounce`)
- `punch(el | (scale) => void, { scale?, durationMs?, ease? })`
- `impact(opts)`, `cue(preset, overrides?)`, `clear()`, `setSfx(sfx)`, `setParticles(fx)`, `setReducedMotion(on)`, `destroy()`
- CSS 변수(`JUICE_CSS_VARS`)로 스타일을 바꿀 수 있어요: `--hr-juice-font`, `--hr-juice-stroke`, `--hr-juice-damage`, `--hr-juice-crit`, `--hr-juice-heal`, `--hr-juice-coin`, `--hr-juice-combo`, `--hr-juice-info`.
