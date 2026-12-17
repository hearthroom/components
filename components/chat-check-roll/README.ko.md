# 채팅 판정·주사위 굴림 카드

`official/chat-check-roll`은 텍스트 어드벤처와 TRPG 카드에 결정적 능력치 판정(`d20`, `d100` CoC, `2d6` PbtA, 대항·사용자 정의 표)을 제공합니다. 코드가 정보 방화벽 안에서 진짜 성공·실패를 먼저 계산하고 주사위 연출을 보여 준 뒤, 확정된 결과만 AI에 전달해 봐주기를 막아요.

## AI 에이전트에게 요청하는 법

- "`official/chat-check-roll`을 내 조사 카드에 설치해서, 자물쇠 따기나 이성 판정이 나오면 숨겨진 난이도의 d100 주사위 카드를 띄우고 확정된 결과만 채팅으로 보내게 해 줘."
- "`official/chat-check-roll`을 `official/sfx-synth`와 `official/game-juice`에 연결해서, 대성공이면 금빛 플래시와 효과음을, 대실패면 화면 흔들림을 넣어 줘."

## 언제 쓰고, 언제 건너뛸까

- **사용할 때**: 채팅 모험·TRPG 카드에 시각적 주사위 판정(`d20`, `d100`, `2d6`, 대항 표), 유리/불리 보정, 숨겨진 난이도와 미발동 함정을 감추는 정보 방화벽이 필요할 때.
- **건너뛸 때**: UI 없이 순수 확률 계산(가중치 뽑기, 천장, 카드 덱, 주사위 식)만 필요하다면 `official/game-rng-kit`을 직접 사용하세요.

## 설치 및 최소 예시

```sh
hearthroom component add official/chat-check-roll --dir my-card
hearthroom media manifest my-card
```

```js
const { createCheckRoller } = await import(url('chat-check-roll'));

const roller = createCheckRoller({
  seed: 'antiques-night-1',
  sdk,
  sfx,   // 선택: official/sfx-synth
  juice, // 선택: official/game-juice
});

roller.mount(container, {
  label: '자물쇠 따기',
  system: 'd20',
  stat: 3,
  statLabel: '민첩',
  modifiers: [{ label: '녹슨 락픽', value: -1 }],
  dc: 14,
  firewall: true,
  triggers: {
    success: { effect: '자물쇠가 딸깍 열렸다' },
    failure: { effect: '함정은 발동하지 않았다' },
    critFailure: { effect: '독침 함정이 발동했다', stateDelta: { hp: -4 } },
  },
}, {
  onRoll: ({ internal }) => applyLocalState(internal.stateDelta),
});
```

## 지원 규칙과 API 요약

| 규칙 | 기본 기능 |
|---|---|
| `d20` | 1d20, 유리(`2d20kh1`), 불리(`2d20kl1`), 자연 20/1 대성공·대실패, 선택 `partialMargin`. |
| `d100` | CoC 7판 하향 판정, 보통/어려움/극단적 기준, 보너스/페널티 십의 자리 주사위(`0..3`), 기능 `<50`은 96–100, `>=50`은 100 대실패. |
| `2d6` | PbtA 구간(`6-` / `7–9` / `10+`), 유리(`3d6kh2`), 불리(`3d6kl2`), 선택 `12+` / `2` 극단 판정. |
| `opposed` | 숨겨진 상대와의 대항 굴림(`opponentExpr` + `opponentStat`) 또는 사용자 정의 결과표(`table`). |

- `resolveCheck(spec, { rng?, seed?, locale?, copy? })` — `{ publicResult, promptText, internal }`을 반환하는 결정적 판정 엔진.
- `formatCheckPrompt(resolution, { locale?, copy?, marginMode? })` — 5개 언어 판정 결과 문장 생성기(`'exact' | 'band' | 'none'`).
- `mountCheckCard(options)` — `--chat-*` 라이트·다크 테마와 `prefers-reduced-motion`을 따르는 주사위 카드를 표시하고, 클릭 시 동기로 `sdk.message.send`를 호출.
- `createCheckRoller(options)` — 단일 결정적 RNG 스트림, 공개 판정 기록, 마운트된 카드를 함께 관리.

## 방화벽과 보안 경계

- 기본값 `firewall: true`에서 숨겨진 `dc`, `threshold`, `opponentStat`, 사용자 정의 `table`, 발동되지 않은 `triggers`는 `internal`에만 남으며 `publicResult`, 리플레이 상태, `promptText`에 절대 포함되지 않아요.
- 카드의 비공개 설정이나 로어북을 읽지 않으며 자체 AI 호출도 하지 않아요.
