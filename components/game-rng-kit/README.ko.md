# 결정적 랜덤·주사위·덱·일일 시드 도구

`official/game-rng-kit`은 게임과 텍스트 어드벤처 카드에 재현 가능한 가중치 뽑기, 소프트·하드 천장, RPG 주사위 식, 자동 셔플 JSON 카드 덱, 전 세계 공통 UTC 일일 시드를 더해 줍니다. 같은 시드에서는 언제나 똑같은 결과가 나오므로 새로고침해도 손패나 드롭이 바뀌지 않아요.

## AI 에이전트에게 요청하는 법

- "`official/game-rng-kit`을 내 카드에 설치해서, 레벨업 3지선다는 가중치 뽑기로 만들고 10회 연속 미당첨 시 천장이 발동하게 해 줘."
- "`official/game-rng-kit`으로 뽑기 덱·손패·버린 더미·소멸 더미를 관리해서, 덱이 비면 버린 더미를 자동으로 다시 섞게 해 줘."

## 언제 쓰고, 언제 건너뛸까

- **사용할 때**: 재현 가능한 가중치 보상, 천장 카운트, RPG 주사위 식(`2d6+3`, `2d20kh1`, `4d6dl1`), 카드 덱 관리, 매일 공통 시드가 필요할 때.
- **건너뛸 때**: 채팅 어드벤처에 주사위 애니메이션과 숨겨진 난이도 방화벽이 달린 판정 카드가 필요하다면 `official/chat-check-roll`을 설치하세요(이 라이브러리 위에 만들어졌습니다).

## 설치 및 최소 예시

```sh
hearthroom component add official/game-rng-kit --dir my-game
hearthroom media manifest my-game
```

```js
const { weightedPick, rollDice, pityRoll, createDeck, drawCards, dailySeed } =
  await import(game.assets.url('game-rng-kit'));

// game-core 커맨드 안에서는 ctx.rng를 넘겨 리플레이 일치를 유지하세요:
const check = rollDice(rng, '2d6+3');
const drop = weightedPick(rng, [
  { item: '물약', weight: 70 },
  { item: '유물', weight: 30 },
]);
const pity = pityRoll(rng, { baseRate: 0.05, streak: draft.streak, softPityAt: 7, hardPityAt: 10 });
draft.streak = pity.nextStreak;

const deck = createDeck(['베기', '방어', '불꽃', '집중'], rng);
const { drawn, reshuffled } = drawCards(deck, 3, rng);
const todaySeed = dailySeed(); // 예: 'daily:2026-12-17'
```

## API 요약

| 함수 | 반환값 | 용도 |
|---|---|---|
| `createSeededRng(seed)` | `{ next(), int(maxExclusive) }` | `official/game-core`와 동일한 알고리즘의 독립 결정적 RNG. |
| `forkSeed(baseSeed, salt)` | `string` | 원본 시드를 노출하지 않는 충돌 없는 하위 시드 생성. |
| `dailySeed(utcDateStr?)` | `string` | 전 세계 공통 UTC 일일 시드(`'daily:YYYY-MM-DD'`). |
| `weightedPick(rng, items)` | `T` | `{ item, weight }[]`에서 가중치 추첨(가중치 0 제외). |
| `shuffle(rng, list)` | `T[]` | 원본 배열을 바꾸지 않는 Fisher-Yates 셔플. |
| `sample(rng, list, count)` | `T[]` | 중복 없이 `count`개 추출. |
| `parseDiceExpr(expr)` | `{ expr, terms, modifier }` | RNG를 소모하지 않고 주사위 식을 검증. |
| `rollDice(rng, expr)` | `{ total, rolls, kept, dropped, modifier, expr }` | RPG 주사위 식 계산(`d20`, `2d6+3`, `2d20kh1`, `2d20kl1`, `4d6dl1`, `1d8+1d4-1`). |
| `pityRoll(rng, opts)` | `{ hit, nextStreak, rate }` | 소프트 천장으로 확률을 올리고 `hardPityAt`에서 확정 당첨 및 연패 초기화. |
| `createDeck(cards, rng?)` | `{ draw, hand, discard, exhaust }` | 순수 JSON 덱 상태 생성. |
| `drawCards(deck, count, rng)` | `{ drawn, reshuffled }` | 손패로 뽑고, 덱이 비면 버린 더미를 자동으로 재셔플. |
| `discardCard(deck, index, exhaust?)` | `T \| null` | 손패의 카드를 버린 더미 또는 소멸 더미로 이동. |

외부 의존성과 AI 호출이 없으며, 카드의 비공개 설정이나 로어북은 읽지 않아요.
