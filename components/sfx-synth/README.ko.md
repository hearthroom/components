# 파라미터 효과음 엔진 (`official/sfx-synth`)

`official/sfx-synth`는 별도 오디오 파일이나 WASM 없이도 게임에 바로 쓸 수 있는 32가지 효과음 프리셋과 텍스트 기반 효과음 합성기를 20 KB 미만으로 제공해요. 외부 네트워크 요청 없이 Web Audio 다중 레이어와 필터로 클릭, 타격, 코인, 카드 뒤집기, 도장, 폭발을 완성도 있는 게임 사운드로 합성해요.

## AI 에이전트에게 요청하는 방법

게임 카드를 만들 때 아래 문장을 그대로 복사해서 요청할 수 있어요.

- "`official/sfx-synth`를 게임에 설치하고 `click`, `confirm`, `hit`, `crit`, `coin`, `victory` 효과음을 연결해 줘. 연속 재생할 때는 `vary`로 음높이를 살짝 바꿔 줘."
- "`official/sfx-synth`로 `cardFlip`, `stamp`, `alert` 소리를 붙이고, `describe`로 묵직한 나무 망치 소리를 하나 만들어서 등록해 줘."

## 언제 쓰고, 언제 쓰지 않나요

- **추천 상황**: 버튼 클릭, 공격과 피격, 코인 획득, 카드 뒤집기, 주사위, 마법, 도장, 경매 망치, 경고 같은 즉각적인 상호작용 피드백.
- **비추천 상황**: 게임 긴장도나 AI 대기 상태에 맞춰 계속 흐르는 배경 음악은 `official/adaptive-music`을 사용해요. 두 컴포넌트는 하나의 `AudioContext`를 공유해서 함께 쓸 수 있어요.

## 설치 및 최소 예시

```sh
hearthroom component add official/sfx-synth --dir my-game
hearthroom media manifest my-game
```

에셋 매니페스트에서 `dist/index.mjs`에 짧은 키 이름(예: `sfx-synth`)을 지정한 뒤 불러와 사용해요.

```js
const { createSfxSynth } = await import(game.assets.url('sfx-synth'));

const sfx = createSfxSynth({ volume: 0.85 });
stage.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

sfx.define('slimeHit', sfx.describe('wet slime hit with wooden stick', 'v1'));

game.on('coin', () => sfx.play('coin', { vary: 0.08 }));
game.on('hit', () => sfx.play('slimeHit', { vary: 0.14 }));
sdk.on('dispose', () => sfx.destroy());
```

### `official/adaptive-music`과 `AudioContext` 공유하기

```js
const ctx = new AudioContext();
const music = new SoundEngine(ctx, score, { wasmUrl, workletUrl });
const sfx = createSfxSynth({ audioContext: ctx, destination: music.g.sfx });
// sfx.destroy()는 자체 노드만 해제하고 공유 AudioContext는 닫지 않아요.
```

## 기본 프리셋 목록 (32종)

### UI 및 피드백
| 프리셋 이름 | 용도 |
|---|---|
| `click` | 버튼 클릭과 기본 메뉴 선택. |
| `hover` | 커서가 항목이나 카드 위를 지날 때의 가벼운 반응음. |
| `confirm` | 결정 제출, 구매, 게임 시작을 알리는 밝은 2음 확인음. |
| `cancel` | 창 닫기, 취소, 뒤로 가기 동작. |
| `error` | 조건 미달이나 잘못된 입력을 알리는 낮은 거부음. |
| `alert` | 낮은 체력, 위기 이벤트, 위반 감지를 알리는 2단 경고음. |
| `typewriter` | 대사 한 글자 출력이나 타자기 입력 소리. |

### 전투 및 액션
| 프리셋 이름 | 용도 |
|---|---|
| `hit` | 기본 공격 적중이나 근접 충돌의 묵직한 타격음. |
| `crit` | 치명타, 방어 파괴, 높은 배율 공격의 강렬한 타격음. |
| `hurt` | 플레이어 피해나 함정 발동 시 피격음. |
| `slash` | 검이나 칼날을 휘두르는 날카로운 베기 소리. |
| `laser` | 에너지 빔이나 SF 사격 발사음. |
| `explosion` | 폭탄 폭발이나 적 처치 시 저음 충격파와 굉음. |
| `shield` | 방어 성공, 패링, 방패 반사의 금속 울림음. |
| `whoosh` | 회피, 대시, 빠른 화면 전환의 바람 가르는 소리. |

### 보상 및 진행
| 프리셋 이름 | 용도 |
|---|---|
| `coin` | 코인 획득이나 점수 추가 시 맑은 2음 차임. |
| `pickup` | 포션, 재료, 전리품을 줍는 경쾌한 상승음. |
| `powerup` | 버프 획득이나 충전 완료 시 에너지가 차오르는 소리. |
| `heal` | 체력 회복이나 상태 정화의 따뜻한 화음. |
| `unlock` | 단서 해금, 도감 등록, 새 스테이지 개방 알림음. |
| `levelUp` | 레벨 업이나 목표 달성 시 경쾌한 아르페지오. |
| `victory` | 스테이지 클리어와 승리를 알리는 팡파르. |
| `gameover` | 패배나 시간 종료 시 하강 종지음. |

### 이동, 환경 및 마법
| 프리셋 이름 | 용도 |
|---|---|
| `jump` | 점프나 말의 도약을 표현하는 탄력 있는 상승음. |
| `step` | 발걸음이나 칸 이동. 연속 재생 시 `{ vary: 0.15 }`와 함께 쓰면 자연스러워요. |
| `splash` | 입수, 물보라, 슬라임 점프의 물방울 소리. |
| `magic` | 주문 시전, 마법 발동, 순간이동의 반짝이는 소리. |
| `door` | 걸쇠 소리 뒤 묵직한 나무 문이나 보물상자 여닫는 소리. |

### 보드게임, 카드 및 심판
| 프리셋 이름 | 용도 |
|---|---|
| `cardFlip` | 카드 뽑기, 뒤집기, 좌우 스와이프의 종이 마찰음. |
| `diceRoll` | TRPG 판정이나 보드게임 주사위가 구르는 연속 소리. |
| `stamp` | 심사 승인, 반려 날인, 출석 도장을 찍는 묵직한 소리. |
| `gavel` | 경매 낙찰이나 판결 선고의 단단한 나무 망치 소리. |

## API 요약

| 내보내기 / 메서드 | 설명 |
|---|---|
| `createSfxSynth(options?)` | 합성기 인스턴스를 만들어요. 옵션: `audioContext`, `destination`, `volume` (`0..1`, 기본 `0.8`), `muted` (기본 `false`), `maxVoices` (동시 발음 상한, 기본 `8`). |
| `sfx.unlock()` | 일시 중단된 `AudioContext`를 재개해요. 첫 사용자 입력 이벤트 안에서 호출해요. |
| `sfx.play(nameOrPatch, opts?)` | 프리셋 이름, 등록한 이름, 또는 `SfxPatch`를 재생해요. 옵션: `volume` (`0..2`), `pitch` (`0.25..4`), `pan` (`-1..1`), `vary` (`0..0.3`), `cooldownMs` (기본 `30`ms). |
| `sfx.define(name, patch)` | 커스텀 사운드를 이름으로 등록하거나 덮어써요. |
| `preset(name, seed?)` | 기본 프리셋의 복제본을 돌려줘요. `seed`를 넣으면 결정적인 미세 변형을 적용해요. |
| `describe(prompt, seed?)` | 영어·중국어 설명 문구를 로컬 규칙으로 결정적인 `SfxPatch`로 변환해요. AI 비용이 들지 않아요. |
| `mutate(patch, amount?, seed?)` | 원본을 건드리지 않고 변형된 복제본(`amount` `0..1`, 기본 `0.15`)을 만들어요. |
| `sfx.setVolume(v)` / `sfx.setMuted(on)` | 볼륨과 음소거를 제어해요. `sfx.volume`과 `sfx.muted`로 읽을 수 있어요. |
| `sfx.activeVoices` | 현재 재생 중인 보이스 수예요 (`maxVoices` 이하로 제한). |
| `sfx.destroy()` | 재생 중인 보이스를 멈추고 노드를 해제해요. 내부에서 만든 `AudioContext`만 닫아요. |
| `PRESET_NAMES` | 32개 기본 프리셋 이름이 담긴 읽기 전용 배열이에요. |

## 로컬 시청 페이지

저장소 루트를 로컬 서버로 띄운 뒤 브라우저에서 `components/sfx-synth/demo/audition.html`을 열면 32개 프리셋을 직접 들어 보고 `vary`, `describe()`, `official/adaptive-music` 공존 동작을 확인할 수 있어요.
