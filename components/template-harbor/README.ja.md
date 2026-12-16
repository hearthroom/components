# 港テンプレート

ゲームコアで作った、小さいながら完結したゲームです。プレイヤーは 6×6 のマス目の海で船を動かし、木箱を拾って港で売ります。燃料が尽きる前に 10 コイン稼げば勝ちです。航路の区切りごとに、AI が演じる港長が天気を決めます。

読んで、写して使うためのテンプレートです。短いファイルの中で、コマンド、イベント、シード値による木箱のランダム配置、ほかのコマンドと同じように回答を検証する AI のステップ、AI が有効な回答を返さなかったときに代わりに働くルールを示しています。

## 使いどころ

- 初めてゲームカードを作るので、動く出発点がほしい場合。
- ゲームを AI の応答待ちで止めずに、AI 呼び出しをターンに組み込む方法を知りたい場合。
- サイト、アダプター、公開の流れを試すために、セーブ、復元、有料のステップを一通り通る短いゲームが必要な場合。

## インストール

```sh
hearthroom component add official/template-harbor --dir my-game
hearthroom media manifest my-game
```

`official/game-core` も一緒にインストールされます。画面を描くには、`official/engine-phaser` か `official/engine-three` も追加してください。どちらにも `dist/templates/harbor.mjs` が入っていて、このゲームとそのシーンを 1 つのモジュールにまとめています。

港長には、追加のAI呼び出しの設定とツールが 1 つずつ必要です。
- `templates/contexts/harbormaster.json` とそのプリセットを、カードの `contexts/` にコピーします。
- `templates/tools.json` にあるツールを、`card.json` の `tools` に追加します。

## 最小の例

```js
const { createGame } = await import(url('core'));
const { harbor, harborScene } = await import(url('engine/harbor'));   // dist/templates/harbor.mjs
const { createPhaserAdapter } = await import(url('engine/adapter'));
const Phaser = (await import(url('engine/phaser'))).default;

const game = createGame(harbor, sdk, { assetManifest: MANIFEST });
await game.save.restore();          // セーブがなければ、シーンが新しいゲームを始める
sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate' }) });
await adapter.mount(sdk.stage.el(), game);
```

ステータス行、有料の天気予報ステップ、停止画面までそろった起動ルールの完全な例は、このリポジトリの `cards/harbor/launch.mjs` を参照してください。

## インターフェース

`dist/harbor.mjs` がエクスポートするもの：
- `harbor`：ゲーム定義
- `SIZE`、`DOCK`、`GOAL`
- `crateCells(state)`

| コマンド | 送り手 | 効果 |
|---|---|---|
| `start` | システム | 新しい盤面を用意します。船は港にあり、燃料は 30、木箱が配置されます |
| `move` | プレイヤー | `{ dir: 'n' \| 's' \| 'e' \| 'w' }`：1 マス進みます。燃料を 1、嵐のときは 2 消費します。霧のときは木箱を 2 つまでしか積めません |
| `dock` | プレイヤー | 港で積み荷を売り（穏やかな天気なら値段は 2 倍）、燃料を 4 補給します |
| `weather` | モデルまたはシステム | `{ kind: 'calm' \| 'fog' \| 'storm', line? }`：次の航路の天気を決めます。港長のひと言を付けることもできます |

ゲームが出すイベント：

| イベント | タイミング |
|---|---|
| `harbor:started` | 新しい盤面の準備ができた |
| `boat:moved` | 船が 1 マス進んだ |
| `crate:picked` | 船が木箱を拾った |
| `cargo:sold` | 港で積み荷を売った |
| `harbor:over` | ゲームに勝った、または負けた |
| `weather:changed` | 次の航路の天気が変わった |

天気予報のステップでは、`harbormaster` に `weather` ツールの呼び出しを頼みます。ツールの引数の形式は `weather` コマンドの形式と同じなので、ゲームコアはモデルの呼び出しをほかのコマンドと同じように検証します。

## 制限

- 天気予報は有料のモデル呼び出しです。実行する前に費用を表示してください。テンプレート自身が勝手にポイントを使うことはありません。
- モデルが有効な呼び出しを返さなかった場合は、コインの枚数に応じて天気を順に切り替えるルールが代わりに働きます。ゲームがモデルを待って止まることはありません。
- このゲームには `contexts`（追加のAI呼び出し）の機能が必要です。この機能がないサイトでは、`official/game-barrier` が「今は遊べません」のパネルを表示します。
- 例の起動ルールに含まれる文言は、英語と繁体字中国語の仮の文章です。実際のカードでは自分で書いてください。
