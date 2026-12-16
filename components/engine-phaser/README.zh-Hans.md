# Phaser 4 适配

这个组件让 Phaser 4 场景运行在游戏卡的全页舞台（游戏占满整页的画面）上。游戏状态由游戏核心保存，场景只负责把状态画出来，并把点击转换成命令。Phaser 的生命周期由适配层处理：调整尺寸、暂停、解锁声音，玩家离开舞台时负责销毁。

组件包含 Phaser 4.3.0、适配层和一个可以直接玩的港口模板。

## 适用场景

- 游戏是 2D 的：精灵、瓦片、简单物理、补间动画。
- 想用 Phaser 的加载、输入和声音，但不用它的存档系统。进度保存在游戏核心里，刷新页面、切换对话、回溯之后都不会丢失。

3D 游戏改用 `official/engine-three`。卡片只由 HTML 按钮和文字组成时，两个适配层都用不上。

## 安装

```sh
hearthroom component add official/engine-phaser --dir my-game
hearthroom media manifest my-game
```

同时会安装 `official/game-core`。文件位于 `assets/components/official/engine-phaser@<version>/`，素材清单用文件路径作为每个文件的键名。给需要加载的两个文件起个短键名，例如 `dist/phaser.esm.min.js` 用 `engine/phaser`，`dist/index.mjs` 用 `engine/adapter`，以后更新组件时代码就不用改。

## 最小示例

```js
const Phaser = (await import(url('engine/phaser'))).default;
const { createPhaserAdapter } = await import(url('engine/adapter'));

const scene = {
  preload(ctx) { ctx.load('boat'); },              // 素材清单里的键名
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

`url(key)` 和启动规则里的用法一样，从卡片的素材清单读取文件地址。`game` 由 `official/game-core` 的 `createGame` 创建。

## 接口

`createPhaserAdapter({ Phaser, sdk, scene, config })`

`config` 会合并到 Phaser 的游戏配置中，例如 `backgroundColor`、`scale.min`/`scale.max`。适配层始终让画布随容器调整尺寸，图片一律以 CORS 方式加载。

你提供的 `scene` 对象：

| 钩子 | 调用时机 |
|---|---|
| `create(ctx)` | 必填，根据 `ctx.game.state` 创建画面对象 |
| `preload(ctx)` | 在 `create` 之前调用，用 `ctx.load(key)` 把素材加入加载队列 |
| `update(ctx, time, delta)` | 未暂停时每帧调用 |
| `onEvents(ctx, events)` | 收到一条命令产生的事件时 |
| `rebuild(ctx, state)` | 还原之后（加载存档、回溯、切换对话）。没有实现时，适配层会清空场景并重新调用 `create` |
| `snapshotTransient(ctx)` / `restoreTransient(ctx, data)` | 重新挂载时，保留不属于游戏状态的效果 |

`ctx` 提供：
- `scene`，即 Phaser 场景；
- `Phaser`、`game` 和 `adapter`；
- `dispatch(name, args)`，发送玩家命令；
- `url(key)`；
- `load(key, kind?)`，加载素材清单里的图片、音频或 JSON 文件。

适配层本身的方法：

| 方法 | 作用 |
|---|---|
| `mount(el, game)` | 在 `el` 中启动 Phaser |
| `unmount()` | 销毁 Phaser 实例 |
| `pause()` / `resume()` | 暂停、恢复游戏循环和声音 |
| `resize()` | 立即把画布调整为容器尺寸 |
| `setMuted(on)` | 开启或关闭静音 |

## 限制

- 不要在场景里修改状态，需要修改时发送命令。否则回放结果会和玩家当时看到的不一致。
- 修改布局之后、开放新一回合的输入之前，调用 `adapter.resize()`。不要自己调用 Phaser 的 `scale.refresh()`。
- 页面隐藏时，适配层会自动暂停；玩家第一次点击时解锁声音；收到 `stage:close` 和 `dispose` 时卸载。
- 用卡片自己的按钮关闭舞台时，平台不会发送 `stage:close`。请使用 `official/game-barrier` 的关闭按钮，它会执行同样的清理。
- 脚本和素材只通过素材清单加载，这样同一张卡在素材库托管和 GitHub 托管下都能正常使用。

`dist/templates/harbor.mjs` 是一个完整的小游戏，导出 `harborScene` 和港口的游戏定义，详见 `official/template-harbor`。
