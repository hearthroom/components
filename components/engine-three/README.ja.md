# Three.js アダプター

ゲームカードのステージ（ゲームがページ全体に表示される画面）で Three.js のシーンを動かします。ゲームの状態はゲームコアが持ち、シーンはそこからメッシュを組み立てて、タップをコマンドに変えます。レンダラー、カメラ、タップした物体の判定、GPU のリソースはすべてアダプターが管理します。プレイヤーが離れるとリソースを解放し、ブラウザーが WebGL コンテキストを失ったときは作り直します。

`dist/index.mjs` は Three.js r187 とアダプターを 1 つにまとめたモジュールです。このコンポーネントには、そのまま遊べる港テンプレートも入っています。

## 使いどころ

- 3D のゲームを作る場合。形状（ジオメトリ）と画像テクスチャで組み立て、カメラも自分で動かします。
- Three.js は使いたいが、ゲームループ、リサイズ、一時停止、コンテキストの消失、リソースの解放は自分で書きたくない場合。

2D のゲームには `official/engine-phaser` を使います。

## インストール

```sh
hearthroom component add official/engine-three --dir my-game
hearthroom media manifest my-game
```

`official/game-core` も一緒にインストールされます。ファイルは `assets/components/official/engine-three@<version>/` に置かれます。素材マニフェストで `dist/index.mjs` に `engine/three` のような短いキーを付けておけば、コンポーネントを更新してもコードを書き換える必要がありません。

## 最小の例

```js
const { THREE, createThreeAdapter } = await import(url('engine/three'));

const scene = {
  async create(ctx) {
    ctx.camera.position.set(0, 8, 8);
    ctx.camera.lookAt(0, 0, 0);
    ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x335577, 2));
    const map = await ctx.texture('crate');            // 素材マニフェストのキー
    if (!ctx.active()) return;                          // 読み込み中にプレイヤーが離れた
    ctx.box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map }));
    ctx.scene.add(ctx.box);
  },
  pick(ctx, hits) { if (hits.length) ctx.dispatch('open', {}); },
  onEvents(ctx, events) { for (const e of events) if (e.type === 'box:opened') ctx.box.rotation.y += 1; },
};

sdk.stage.open('full');
const adapter = createThreeAdapter({ THREE, sdk, scene });
await adapter.mount(sdk.stage.el(), game);
```

`url(key)` は起動ルールと同じく、カードの素材マニフェストから URL を取得します。`game` は `official/game-core` の `createGame` で作ります。

## インターフェース

`createThreeAdapter({ THREE, sdk, scene, options })`

- `options.renderer` は `WebGLRenderer` にそのまま渡されます。
- `options.fov` はカメラの視野角です（既定値は 50）。

用意する `scene` オブジェクト：

| フック | 呼ばれるタイミング |
|---|---|
| `create(ctx)` | 必須。`ctx.game.state` からシーンを組み立てます |
| `update(ctx, dt)` | 毎フレーム。`dt` は前のフレームからの秒数で、最大 0.1 です |
| `onEvents(ctx, events)` | 1 つのコマンドが出したイベントを受け取ったとき |
| `rebuild(ctx, state)` | 復元のあと（読み込み、巻き戻し、会話の切り替え）。書かなかった場合、アダプターはシーンを空にしてから `create` をもう一度呼びます |
| `pick(ctx, hits, event)` | タップのあと。タップ位置からのレイキャストで当たった物体を受け取ります。コマンドはここで送ります |
| `key(ctx, event)` | キャンバスにフォーカスがあるときにキーが押されたとき |
| `resize(ctx, width, height)` | ステージの大きさが変わったとき（CSS ピクセル） |
| `dispose(ctx)` | 片付けの前。自分で作ったリソースを解放します |

`ctx` で使えるもの：
- `THREE`、`scene`、`camera`、`renderer`、`game`、`adapter`
- `dispatch(name, args)`：プレイヤーのコマンドを送ります
- `url(key)`
- `texture(key)`：画像テクスチャを読み込みます。同じものは 1 回だけ読み込みます
- `audio(key)`：ゲームコアが事前に読み込んだ音声をデコードします
- `active()`：このマウントが終わると false を返します

アダプターには `mount(el, game)`、`unmount()`、`pause()`、`resume()`、`resize()`、`setMuted(on)` があります。

## 制限

- シーンの中で状態を変更しないでください。変更はコマンドで送ります。そうしないと、リプレイの結果がプレイヤーの見たものと一致しなくなります。
- 描画バッファーの上限は 240 万ピクセル、デバイスピクセル比は 2 までです。スマートフォン向けのシーンは軽くしてください。港テンプレートは描画呼び出し 24 回、三角形 2 万個以内に収めています。
- 非同期の処理のあとは、シーンに触れる前に `ctx.active()` を確認してください。
- レイアウトを変えたら、新しいターンの入力を受け付ける前に `adapter.resize()` を呼んでください。
- ページが非表示になったとき、WebGL コンテキストが失われたときに一時停止し、コンテキストが戻ると作り直します。`stage:close` と `dispose` では、ジオメトリ、マテリアル、テクスチャ、レンダラーを解放します。
- カード独自のボタンでステージを閉じても、`stage:close` は送られません。`official/game-barrier` の閉じるボタンを使ってください。同じ後片付けを行います。

`dist/templates/harbor.mjs` は完結した小さなゲームで、`harborScene` と港のゲーム定義をエクスポートしています。詳しくは `official/template-harbor` を参照してください。
