# 游戏挡板与回到游戏

这个组件处理游戏卡不适合独自应对的几种情况。调用一次，卡片就能获得以下画面：
- 当前站点无法游玩时的说明；
- 主对话那一步没有完成时的对话框；
- 从对话记录还原进度的选项；
- 玩家离开舞台（游戏占满整页的画面）后，输入栏上方的“回到游戏”入口；
- 一个回到对话的按钮，因为全页舞台会盖住站点自己的返回键。

所有画面都支持繁体中文、简体中文、英语、日语、韩语五种语言，颜色跟随对话页的主题。

## 适用场景

基于 `official/game-core` 开发、会打开全页舞台的游戏卡，都应该装上它。全页舞台会盖住站点的返回键，没有它，玩家就没办法回到对话。它处理以下情况：

- 站点缺少游戏需要的能力，例如额外 AI 调用。
- 某个回合的主对话消息发送失败，或者无法确定结果。
- 玩家回溯、创建分支或切换对话之后，当前对话没有存档。
- 玩家关闭了舞台，想继续玩。

## 安装

```sh
hearthroom component add official/game-barrier --dir my-game
hearthroom media manifest my-game
```

同时会安装 `official/game-core`。在素材清单里给 `dist/index.mjs` 起个短键名，例如 `barrier`。

## 最小示例

```js
const { createBarrier } = await import(url('barrier'));

const barrier = createBarrier({
  sdk, game, root,                          // root：你在舞台里设置了定位的元素
  mount: () => adapter.mount(host, game),   // 玩家回来时会再次调用
  unmount: () => adapter.unmount(),
  onNewGame: () => startNewGame(),          // 传入后才会提供从对话记录还原
});
header.prepend(barrier.closeButton({ onClose: saveDraft }));

await game.save.restore();
await barrier.whenPlayable();               // 站点无法游玩时在这里等待
await adapter.mount(host, game);
barrier.mounted();
```

挡板要在 `game.save.restore()` 和 `game.turn.resume()` 之前创建，因为刷新页面时可能遇到仍在进行中的主对话步骤。

## 接口

`createBarrier(options)` 的选项：

| 选项 | 含义 |
|---|---|
| `sdk`、`game`、`root` | 沙箱 sdk、游戏，以及你在舞台里的元素。面板会覆盖在 `root` 上 |
| `mount()`、`unmount()` | 把引擎显示到画面上、从画面上移除 |
| `onNewGame()` | 可选。在当前对话里开新的一局；游戏核心拒绝开局时返回 `false` |
| `onRetry()` | 可选。主对话那一步没有发出时，增加一个“再试一次”按钮 |
| `needs` | 游戏需要的能力，默认 `['contexts']`；只用主对话的卡片传 `[]` |
| `canRestore()` | 可选，卡片自己的锁：返回 false 时暂不提供还原 |
| `onStripChange(height)` | 顶部的还原提示条出现或消失时调用 |
| `text` | 覆盖导出的 `BARRIER_TEXT` 里的任意一条文案 |

返回的挡板：

| 成员 | 作用 |
|---|---|
| `whenPlayable()` | 站点可以游玩这张卡之后才 resolve |
| `mounted()` | 通知挡板引擎已经显示在画面上 |
| `closeButton({ className, onClose })` | 返回一个回到对话的按钮。点击后先执行 `onClose`，再关闭舞台、收起引擎 |
| `offerRestore()` / `offerHistoryRestore()` | 手动显示还原对话框或还原提示条 |
| `blocked`、`restoreOffered` | 当前状态 |

玩家会看到的画面：
- **A**（站点无法游玩）：整页说明，附一个回到对话的按钮。
- **B**（主对话那一步没有完成）：对话框带“回到游戏”按钮；这一步没有发出时，还会有“再试一次”。
- **R**（当前对话没有存档）：“从对话记录还原”或“开新的一局”。
- **提示条**：对话记录里可能有之前的进度时，顶部出现一条不打扰的提示。
- **回到游戏**：舞台关闭后，输入栏上方的入口。

每种整页面板也都有回到对话的按钮。面板显示期间，卡片自己的关闭按钮会隐藏。

## 限制

- `root` 必须设置定位（`relative` 或 `absolute`）。
- 额外 AI 调用的步骤不会弹出挡板。结果请显示在卡片自己的状态栏里；只有结算为零的步骤才能标为免费。
- 传入 `onNewGame` 之后，还原由挡板负责：不要再显示自己的“没有存档”面板，也不要在自动流程里从对话记录还原。
- 游戏核心锁定游戏时（`newer_progress`、`progress_unverified`），挡板会撤回还原选项。卡片只用文字显示请玩家刷新页面的那句话，不放刷新按钮。
- 想让提示条显示在你的页头下方，在 `root` 上设置 `--hr-game-strip-top`。
- 卡片自己调用 `sdk.stage.close()` 时，平台不会发送 `stage:close`。请使用 `closeButton`，它会执行同样的清理。
- 挡板会在 `document.head` 中添加一份全局样式表 `#hr-game-barrier-css`。
