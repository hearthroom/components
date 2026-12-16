# Phaser 4 アダプター

ゲームカードのステージ（ゲームがページ全体に表示される画面）で Phaser 4 のシーンを動かします。ゲームの状態はゲームコアが持ち、シーンはそれを描画して、タップをコマンドに変えるだけです。サイズ調整、一時停止、音声の有効化、プレイヤーがステージを離れたときの後片付けといった Phaser のライフサイクルは、アダプターが引き受けます。

このコンポーネントには Phaser 4.3.0、アダプター、そのまま遊べる港テンプレートが入っています。

## 使いどころ

- 2D のゲームを作る場合。スプライト、タイル、簡単な物理演算、トゥイーンなど。
- Phaser の読み込み、入力、音声は使いたいが、セーブ機能は使わない場合。進行状況はゲームコアに保存されるので、再読み込み、会話の切り替え、巻き戻しのあとも残ります。

3D のゲームには `official/engine-three` を使います。HTML のボタンとテキストだけでできたカードなら、どちらのアダプターも必要ありません。

## インストール

```sh
hearthroom component add official/engine-phaser --dir my-game
hearthroom media manifest my-game
```

`official/game-core` も一緒にインストールされます。ファイルは `assets/components/official/engine-phaser@<version>/` に置かれます。素材マニフェストでは、各ファイルのキーはパスになります。読み込む 2 つのファイルには短いキーを付けてください。たとえば `dist/phaser.esm.min.js` には `engine/phaser`、`dist/index.mjs` には `engine/adapter` です。こうしておけば、コンポーネントを更新してもコードを書き換える必要がありません。

## 最小の例

```js
const Phaser = (await import(url('engine/phaser'))).default;
const { createPhaserAdapter } = await import(url('engine/adapter'));

const scene = {
  preload(ctx) { ctx.load('boat'); },              // 素材マニフェストのキー
  create(ctx) {
    const { boat } = ctx.game.state;
    ctx.sprite = ctx.scene.add.image(boat.x * 64, boat.y * 64, 'boat');
    ctx.scene.input.on('pointerdown', (p) => ctx.dispatch('move', { x: p.x, y: p.y }));
  },
  onEvents(ctx, events) {
    for (const e of events) if (e.type === 'boat:moved') ctx.sprite.setPosition(e.x * 64, e.y * 64);
  },
};

sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)` は起動ルールと同じく、カードの素材マニフェストから URL を取得します。`game` は `official/game-core` の `createGame` で作ります。

## インターフェース

`createPhaserAdapter({ Phaser, sdk, scene, config })`

- `config` は Phaser のゲーム設定にマージされます（`backgroundColor` や `scale.min`／`scale.max` など）。アダプターは常にリサイズモードを使い、画像は CORS 付きで読み込みます。

用意する `scene` オブジェクト：

| フック | 呼ばれるタイミング |
|---|---|
| `create(ctx)` | 必須。`ctx.game.state` から画面上のオブジェクトを作ります |
| `preload(ctx)` | `create` の前。`ctx.load(key)` で素材を読み込み待ちに加えます |
| `update(ctx, time, delta)` | 一時停止中でなければ毎フレーム |
| `onEvents(ctx, events)` | 1 つのコマンドが出したイベントを受け取ったとき |
| `rebuild(ctx, state)` | 復元のあと（読み込み、巻き戻し、会話の切り替え）。書かなかった場合、アダプターはシーンを空にしてから `create` をもう一度呼びます |
| `snapshotTransient(ctx)`／`restoreTransient(ctx, data)` | ゲームの状態に含まれない演出を、再マウントの前後で引き継ぐとき |

`ctx` で使えるもの：
- `scene`（Phaser のシーン）
- `Phaser`、`game`、`adapter`
- `dispatch(name, args)`：プレイヤーのコマンドを送ります
- `url(key)`
- `load(key, kind?)`：素材マニフェストにある画像、音声、JSON を読み込みます

アダプターのメソッド：

| メソッド | 動作 |
|---|---|
| `mount(el, game)` | `el` の中で Phaser を起動します |
| `unmount()` | Phaser を片付けます |
| `pause()`／`resume()` | ゲームループと音声を止める／再開します |
| `resize()` | キャンバスをすぐにコンテナの大きさに合わせます |
| `setMuted(on)` | 消音を切り替えます |

## 制限

- シーンの中で状態を変更しないでください。変更はコマンドで送ります。そうしないと、リプレイの結果がプレイヤーの見たものと一致しなくなります。
- レイアウトを変えたら、新しいターンの入力を受け付ける前に `adapter.resize()` を呼んでください。Phaser の `scale.refresh()` を自分で呼ばないでください。
- ページが非表示になると一時停止します。最初のタップで音声を有効にし、`stage:close` と `dispose` でアンマウントします。
- カード独自のボタンでステージを閉じても、`stage:close` は送られません。`official/game-barrier` の閉じるボタンを使ってください。同じ後片付けを行います。
- スクリプトと素材は必ず素材マニフェスト経由で読み込んでください。そうすれば、同じカードが素材ライブラリでも GitHub でのホスティングでも動きます。

`dist/templates/harbor.mjs` は完結した小さなゲームで、`harborScene` と港のゲーム定義をエクスポートしています。詳しくは `official/template-harbor` を参照してください。
