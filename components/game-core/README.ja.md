# ゲームコア

ゲームコアは、Hearthroom のサンドボックスゲームでルールを実行するコンポーネントです。初期状態と「トークンを拾う」「ターンを終える」などのコマンドを定義すると、各操作を検証し、JSON の状態を更新して、その結果を画面に伝えます。

## 使いどころ

ボタンやキー入力、モデルのツール呼び出しに共通のルールを適用したいときに使います。初期状態と乱数シードをそろえれば、プレイ中の操作を再現してルールの動きを確認できます。描画にはカードの DOM やゲームエンジンのアダプターを使えます。

## カードに追加する

コンポーネント一覧を利用できるアカウントでログインし、`hearthroom component add --help` で CLI が対応しているか確認します。サンドボックスカードの親フォルダーで実行してください。`my-game` は実際のフォルダー名に置き換えます。

```sh
hearthroom component add official/game-core --dir my-game
hearthroom component verify my-game
```

選ばれたバージョンと配置先は `hearthroom.lock.json` に記録されます。同じ構成でカードを再現できるよう、このファイルもカードと一緒に管理します。

## 操作を一つ試す

Node.js 24 以降を使います。以下を `my-game/demo-counter.mjs` として保存します。ローカルでは空のオブジェクトを SDK として渡し、カウントのルールを確認します。

```js
import { readFile } from 'node:fs/promises';

const lockUrl = new URL('./hearthroom.lock.json', import.meta.url);
const { components } = JSON.parse(await readFile(lockUrl, 'utf8'));
const core = components.find(({ id }) => id === 'official/game-core');
if (!core) throw new Error('Install official/game-core first.');

const { createGame } = await import(new URL(`${core.dir}/dist/index.mjs`, import.meta.url));
const game = createGame({
  id: 'demo-counter',
  saveVersion: 1,
  initial: () => ({ tokens: 0 }),
  commands: {
    collect: {
      description: 'Collect one token',
      schema: { type: 'object', additionalProperties: false },
      apply(state) {
        state.tokens += 1;
        return [{ type: 'token:collected' }];
      },
    },
  },
}, {}, { seed: 'counter-demo' });

const move = game.dispatch('collect', {});
if (!move.ok) throw new Error(move.error);
console.log(game.state.tokens); // 1
```

実行すると、ターミナルに `1` と表示されます。

```sh
node my-game/demo-counter.mjs
```

## カードに組み込む

サンドボックスはカードの起動関数に SDK を渡します。素材の URL を引くためのマニフェストは、カードのビルド時に用意します。両方を `createGame(definition, sdk, { assetManifest })` に渡してください。[港のカードの起動例](../../cards/harbor/launch.mjs)

`game.on('state:change', () => render(game.state))` で操作や復元の後に描画を更新します。セーブを使う場合は `await game.save.restore()` が `true` を返してからプレイを再開します。プレイヤーが新しいゲームの開始を確定したら `game.save.startNew()` を呼び、戻り値が `true` の場合に操作を有効にします。

| インターフェース | 用途 |
| --- | --- |
| `game.dispatch(name, args)`、`game.state` | 操作を検証して実行し、更新された状態を確認する。 |
| `game.log()`、`game.replay(log)`、`hashState(state)` | 同じ開始地点から操作を再現し、状態を比較する。リプレイの戻り値は確認用の状態。 |
| `game.turn.plan(steps)`、`game.turn.run(quote, { maxCharge })` | 使用予定のポイントと上限を表示し、プレイヤーの確認後に実行する。上限には設定済みの形式修正の再問い合わせも含む。 |
| `game.save.restore()`、`game.save.checkpoint()` | 現在の会話の進行状況を復元するか、チェックポイントを保存する。 |
| `game.assets.url(key)`、`game.assets.preload(group)` | マニフェストから素材の URL を取得するか、一つのグループを先読みする。 |

## 利用時の制約

- 状態とコマンド引数は JSON で表せる形にします。乱数にはコマンド内の `ctx.rng` を使うと、リプレイで同じ操作を再現できます。
- ポイントを使うターンには、書き込み可能なセーブ、現在の会話で確認済みの進行状況、ステップが使う SDK 機能が必要です。送信結果が不明な場合は保留し、プレイヤーが結果の確認を選んだときに `game.turn.resume({ manual: true })` を呼びます。
- モデル入力に秘密の情報は含めないでください。隠し情報があるステップは `replay: 'none'` を指定し、そのステップでモデルが必要とする情報だけを渡します。
- セーブ容量には上限があります。新しい進行状況が別の画面にある場合や、現在の進行状況を確認できない場合は、`game.locked` を見て、ページを再読み込みするか、いったん離れてからこのカードを開き直すよう案内します。

起動、ポイントを使うターン、セーブの復元手順は、次の資料を参照してください。[組み込みガイド](./AGENTS.md) · [TypeScript の型定義](../../contracts/game.d.ts)
