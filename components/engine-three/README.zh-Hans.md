# Three.js 适配

这个组件让 Three.js 场景运行在游戏卡的全页舞台（游戏占满整页的画面）上。游戏状态由游戏核心保存，场景根据状态创建网格模型，并把点击转换成命令。渲染器、相机、拾取和所有 GPU 资源都由适配层管理：玩家离开时释放，浏览器丢失 WebGL 上下文后重新创建。

`dist/index.mjs` 是一个模块，打包了 Three.js r187 和适配层。组件还附带一个可以直接玩的港口模板。

## 适用场景

- 游戏是 3D 的：几何体加图片纹理，相机由你控制。
- 想用 Three.js，但不想自己处理游戏循环、尺寸调整、暂停、上下文丢失和资源释放。

2D 游戏改用 `official/engine-phaser`。

## 安装

```sh
hearthroom component add official/engine-three --dir my-game
hearthroom media manifest my-game
```

同时会安装 `official/game-core`。文件位于 `assets/components/official/engine-three@<version>/`。在素材清单里给 `dist/index.mjs` 起个短键名，例如 `engine/three`，以后更新组件时代码就不用改。

## 最小示例

```js
const { THREE, createThreeAdapter } = await import(url('engine/three'));

const scene = {
  async create(ctx) {
    ctx.camera.position.set(0, 8, 8);
    ctx.camera.lookAt(0, 0, 0);
    ctx.scene.add(new THREE.HemisphereLight(0xffffff, 0x335577, 2));
    const map = await ctx.texture('crate');            // 素材清单里的键名
    if (!ctx.active()) return;                          // 加载过程中玩家已经离开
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

`url(key)` 和启动规则里的用法一样，从卡片的素材清单读取文件地址。`game` 由 `official/game-core` 的 `createGame` 创建。

## 接口

`createThreeAdapter({ THREE, sdk, scene, options })`

- `options.renderer` 会传给 `WebGLRenderer`。
- `options.fov` 设置相机的视场角，默认 50。

你提供的 `scene` 对象：

| 钩子 | 调用时机 |
|---|---|
| `create(ctx)` | 必填，根据 `ctx.game.state` 搭建场景 |
| `update(ctx, dt)` | 每帧调用，`dt` 是距上一帧的秒数，最大 0.1 |
| `onEvents(ctx, events)` | 收到一条命令产生的事件时 |
| `rebuild(ctx, state)` | 还原之后（加载存档、回溯、切换对话）。没有实现时，适配层会清空场景并重新调用 `create` |
| `pick(ctx, hits, event)` | 点击之后调用，传入点击位置的射线检测结果；在这里发送命令 |
| `key(ctx, event)` | 画布获得焦点时按下按键 |
| `resize(ctx, width, height)` | 舞台尺寸变化时（单位为 CSS 像素） |
| `dispose(ctx)` | 销毁之前调用，在这里释放你自己创建的资源 |

`ctx` 提供：
- `THREE`、`scene`、`camera`、`renderer`、`game` 和 `adapter`；
- `dispatch(name, args)`，发送玩家命令；
- `url(key)`；
- `texture(key)`，加载图片纹理，同一张图只加载一次；
- `audio(key)`，解码游戏核心预加载的音频；
- `active()`，本次挂载结束后返回 false。

适配层本身提供 `mount(el, game)`、`unmount()`、`pause()`、`resume()`、`resize()` 和 `setMuted(on)`。

## 限制

- 不要在场景里修改状态，需要修改时发送命令。否则回放结果会和玩家当时看到的不一致。
- 绘图缓冲区上限为 240 万像素，设备像素比上限为 2。手机上的场景要尽量精简，港口模板控制在 24 次绘制调用、2 万个三角形以内。
- 任何异步操作之后，先检查 `ctx.active()` 再操作场景。
- 修改布局之后、开放新一回合的输入之前，调用 `adapter.resize()`。
- 页面隐藏或 WebGL 上下文丢失时，适配层会暂停，上下文恢复后重新创建。收到 `stage:close` 和 `dispose` 时，会释放几何体、材质、纹理和渲染器。
- 用卡片自己的按钮关闭舞台时，平台不会发送 `stage:close`。请使用 `official/game-barrier` 的关闭按钮，它会执行同样的清理。

`dist/templates/harbor.mjs` 是一个完整的小游戏，导出 `harborScene` 和港口的游戏定义，详见 `official/template-harbor`。
