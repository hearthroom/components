# 可重现随机、骰子公式、牌堆与每日种子

`official/game-rng-kit` 让你的游戏与文字冒险卡直接拥有可重现的加权抽奖、软硬保底、RPG 骰子公式、自动重洗的纯 JSON 牌堆，以及全球统一的 UTC 每日挑战种子。同一个种子每次重播结果完全一致，刷新网页也不会让手牌或掉落变化。

## 怎么跟 AI 许愿用上它

- “把 `official/game-rng-kit` 装进我的卡，升级三选一用加权抽取，连抽 10 次没出传说技能就触发保底。”
- “用 `official/game-rng-kit` 管理抽牌堆、手牌和弃牌堆，抽完自动把弃牌洗回去，而且刷新网页后手牌不能变。”

## 什么时候用／什么时候不用

- **适合用**：需要可重现掉落权重、保底计数、RPG 骰子公式（`2d6+3`、`2d20kh1`、`4d6dl1`）、牌组抽弃重洗，或所有人同日同关的每日种子。
- **不必用**：如果你要在聊天冒险里弹出带动画的检定掷骰卡与隐藏难度防火墙，请直接装 `official/chat-check-roll`（它已建在本组件之上）。

## 安装与最小示例

```sh
hearthroom component add official/game-rng-kit --dir my-game
hearthroom media manifest my-game
```

```js
const { weightedPick, rollDice, pityRoll, createDeck, drawCards, dailySeed } =
  await import(game.assets.url('game-rng-kit'));

// 在 game-core 指令内直接传入 ctx.rng，确保重播哈希一致：
const check = rollDice(rng, '2d6+3');
const drop = weightedPick(rng, [
  { item: '药水', weight: 70 },
  { item: '遗物', weight: 30 },
]);
const pity = pityRoll(rng, { baseRate: 0.05, streak: draft.streak, softPityAt: 7, hardPityAt: 10 });
draft.streak = pity.nextStreak;

const deck = createDeck(['斩击', '格挡', '火花', '专注'], rng);
const { drawn, reshuffled } = drawCards(deck, 3, rng);
const todaySeed = dailySeed(); // 例：'daily:2026-12-17'
```

## API 速查

| 函数 | 返回 | 用途 |
|---|---|---|
| `createSeededRng(seed)` | `{ next(), int(maxExclusive) }` | 与 `official/game-core` 同算法的独立确定性随机数流。 |
| `forkSeed(baseSeed, salt)` | `string` | 无碰撞子种子分流，且不外泄原始种子字面。 |
| `dailySeed(utcDateStr?)` | `string` | 全球统一的 UTC 每日挑战种子（`'daily:YYYY-MM-DD'`）。 |
| `weightedPick(rng, items)` | `T` | 按 `{ item, weight }[]` 加权抽取（跳过权重为 0 项目）。 |
| `shuffle(rng, list)` | `T[]` | 不修改原数组的 Fisher-Yates 洗牌。 |
| `sample(rng, list, count)` | `T[]` | 不放回抽取 `count` 个不重复元素。 |
| `parseDiceExpr(expr)` | `{ expr, terms, modifier }` | 解析并验证骰子公式，不消耗随机数。 |
| `rollDice(rng, expr)` | `{ total, rolls, kept, dropped, modifier, expr }` | 掷 RPG 骰子（支持 `d20`、`2d6+3`、`2d20kh1`、`2d20kl1`、`4d6dl1`、`1d8+1d4-1`）。 |
| `pityRoll(rng, opts)` | `{ hit, nextStreak, rate }` | 软保底线性提升，达 `hardPityAt` 必定命中并清零连败数。 |
| `createDeck(cards, rng?)` | `{ draw, hand, discard, exhaust }` | 创建纯 JSON 牌堆状态。 |
| `drawCards(deck, count, rng)` | `{ drawn, reshuffled }` | 抽牌到手牌，抽牌堆空时自动把弃牌堆重洗回抽牌堆。 |
| `discardCard(deck, index, exhaust?)` | `T \| null` | 将手牌移至弃牌堆或消耗堆（消耗牌不再洗回）。 |

本组件零外部依赖、不发起 AI 调用，也不读取任何卡片未公开设定或世界书。
