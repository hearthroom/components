# 再現可能なランダム・ダイス・山札・日替わりシード

`official/game-rng-kit` は、重み付きドロップ抽選、仮天井・天井判定、RPG ダイス式、自動リシャッフル付きの純 JSON 山札、世界共通の UTC 日替わりシードをゲームやチャットカードに追加します。同じシードからは常に同じ結果が再現されるため、再読み込みしても手札や抽選結果がずれません。

## AI エージェントへの頼み方

- 「`official/game-rng-kit` をこのカードに入れて、レベルアップ時の 3 択を重み付き抽選にし、10 回連続でレアが出なければ天井で確定するようにしてください。」
- 「`official/game-rng-kit` で山札・手札・捨て札・除外を管理し、山札が尽きたら自動で捨て札をシャッフルして戻してください。」

## 使う場面／使わない場面

- **使う場面**：再現可能な重み付き抽選、天井カウント、ダイス式（`2d6+3`・`2d20kh1`・`4d6dl1`）、カード山札、日替わりチャレンジシードが必要なとき。
- **使わない場面**：チャット冒険向けにダイス演出付き判定カードと隠し難易度ファイアウォールが欲しい場合は、`official/chat-check-roll` を選んでください（本ライブラリを土台にしています）。

## インストールと最小例

```sh
hearthroom component add official/game-rng-kit --dir my-game
hearthroom media manifest my-game
```

```js
const { weightedPick, rollDice, pityRoll, createDeck, drawCards, dailySeed } =
  await import(game.assets.url('game-rng-kit'));

// game-core コマンド内では ctx.rng を渡してリプレイ一致を保ちます：
const check = rollDice(rng, '2d6+3');
const drop = weightedPick(rng, [
  { item: '回復薬', weight: 70 },
  { item: '遺物', weight: 30 },
]);
const pity = pityRoll(rng, { baseRate: 0.05, streak: draft.streak, softPityAt: 7, hardPityAt: 10 });
draft.streak = pity.nextStreak;

const deck = createDeck(['斬撃', '防御', '火花', '集中'], rng);
const { drawn, reshuffled } = drawCards(deck, 3, rng);
const todaySeed = dailySeed(); // 例：'daily:2026-12-17'
```

## API クイックリファレンス

| 関数 | 戻り値 | 用途 |
|---|---|---|
| `createSeededRng(seed)` | `{ next(), int(maxExclusive) }` | `official/game-core` と同じアルゴリズムの独立した決定論的 RNG。 |
| `forkSeed(baseSeed, salt)` | `string` | 衝突しないハッシュ済みサブシードを生成。 |
| `dailySeed(utcDateStr?)` | `string` | 世界共通の UTC 日替わりシード（`'daily:YYYY-MM-DD'`）。 |
| `weightedPick(rng, items)` | `T` | `{ item, weight }[]` から重み付き抽選（重み 0 は除外）。 |
| `shuffle(rng, list)` | `T[]` | 元の配列を変更しない Fisher-Yates シャッフル。 |
| `sample(rng, list, count)` | `T[]` | 重複なしで `count` 件を抽出。 |
| `parseDiceExpr(expr)` | `{ expr, terms, modifier }` | RNG を消費せずにダイス式を検証。 |
| `rollDice(rng, expr)` | `{ total, rolls, kept, dropped, modifier, expr }` | RPG ダイス式を実行（`d20`・`2d6+3`・`2d20kh1`・`2d20kl1`・`4d6dl1`・`1d8+1d4-1`）。 |
| `pityRoll(rng, opts)` | `{ hit, nextStreak, rate }` | 仮天井で確率が上がり、`hardPityAt` で必ず当選して連続外れをリセット。 |
| `createDeck(cards, rng?)` | `{ draw, hand, discard, exhaust }` | 純 JSON の山札状態を作成。 |
| `drawCards(deck, count, rng)` | `{ drawn, reshuffled }` | 手札へドローし、山札切れ時に捨て札を自動リシャッフル。 |
| `discardCard(deck, index, exhaust?)` | `T \| null` | 手札を捨て札または除外へ移動。 |

外部依存なし・AI 呼び出しなしで動作し、カードの非公開設定やロアブックは一切読み取りません。
