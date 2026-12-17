# 可重現隨機、骰子公式、牌堆與每日種子

`official/game-rng-kit` 讓你的遊戲與文字冒險卡直接擁有可重現的加權抽獎、軟硬保底、RPG 骰子公式、自動重洗的純 JSON 牌堆，以及全球統一的 UTC 每日挑戰種子。同一個種子每次重播結果完全一致，重整網頁也不會讓手牌或掉寶跑掉。

## 怎麼跟 AI 許願用上它

- 「把 `official/game-rng-kit` 裝進我的卡，升級三選一用加權抽取，連抽 10 次沒出傳說技能就觸發保底。」
- 「用 `official/game-rng-kit` 管理抽牌堆、手牌和棄牌堆，抽完自動把棄牌洗回去，而且重整網頁後手牌不能變。」

## 什麼時候用／什麼時候不用

- **適合用**：需要可重現掉寶權重、保底計數、RPG 骰子公式（`2d6+3`、`2d20kh1`、`4d6dl1`）、牌組抽棄重洗，或大家同日同關的每日種子。
- **不必用**：如果你要在聊天冒險裡彈出帶動畫的檢定擲骰卡與隱藏難度防火牆，請直接裝 `official/chat-check-roll`（它已建在本組件之上）。

## 安裝與最小範例

```sh
hearthroom component add official/game-rng-kit --dir my-game
hearthroom media manifest my-game
```

```js
const { weightedPick, rollDice, pityRoll, createDeck, drawCards, dailySeed } =
  await import(game.assets.url('game-rng-kit'));

// 在 game-core 指令內直接傳入 ctx.rng，確保重播雜湊一致：
const check = rollDice(rng, '2d6+3');
const drop = weightedPick(rng, [
  { item: '藥水', weight: 70 },
  { item: '遺物', weight: 30 },
]);
const pity = pityRoll(rng, { baseRate: 0.05, streak: draft.streak, softPityAt: 7, hardPityAt: 10 });
draft.streak = pity.nextStreak;

const deck = createDeck(['斬擊', '格擋', '火花', '專注'], rng);
const { drawn, reshuffled } = drawCards(deck, 3, rng);
const todaySeed = dailySeed(); // 例：'daily:2026-12-17'
```

## API 速查

| 函式 | 回傳 | 用途 |
|---|---|---|
| `createSeededRng(seed)` | `{ next(), int(maxExclusive) }` | 與 `official/game-core` 同演算法的獨立確定性隨機數流。 |
| `forkSeed(baseSeed, salt)` | `string` | 無碰撞子種子分流，且不外洩原始種子字面。 |
| `dailySeed(utcDateStr?)` | `string` | 全球統一的 UTC 每日挑戰種子（`'daily:YYYY-MM-DD'`）。 |
| `weightedPick(rng, items)` | `T` | 依 `{ item, weight }[]` 加權抽取（略過權重為 0 項目）。 |
| `shuffle(rng, list)` | `T[]` | 不修改原陣列的 Fisher-Yates 洗牌。 |
| `sample(rng, list, count)` | `T[]` | 不放回抽取 `count` 個不重複元素。 |
| `parseDiceExpr(expr)` | `{ expr, terms, modifier }` | 解析並驗證骰子公式，不消耗隨機數。 |
| `rollDice(rng, expr)` | `{ total, rolls, kept, dropped, modifier, expr }` | 擲 RPG 骰子（支援 `d20`、`2d6+3`、`2d20kh1`、`2d20kl1`、`4d6dl1`、`1d8+1d4-1`）。 |
| `pityRoll(rng, opts)` | `{ hit, nextStreak, rate }` | 軟保底線性提昇，達 `hardPityAt` 必定命中並歸零連敗數。 |
| `createDeck(cards, rng?)` | `{ draw, hand, discard, exhaust }` | 建立純 JSON 牌堆狀態。 |
| `drawCards(deck, count, rng)` | `{ drawn, reshuffled }` | 抽牌到手牌，抽牌堆空時自動把棄牌堆重洗回抽牌堆。 |
| `discardCard(deck, index, exhaust?)` | `T \| null` | 將手牌移至棄牌堆或消耗堆（消耗牌不再洗回）。 |

本組件零外部依賴、不發起 AI 呼叫，也不讀取任何卡片未公開設定或世界書。
