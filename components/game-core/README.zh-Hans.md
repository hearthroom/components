# 游戏核心

游戏核心运行 Hearthroom 沙箱游戏的规则。你可以定义开局状态和拾取、移动、结束回合等命令。每次操作先通过规则校验，再更新 JSON 状态，并把结果通知界面。

## 适用场景

当玩家点击按钮、按键操作和模型调用工具都要经过同一套规则时，用核心来统一处理。定位问题时，用同一个初始状态和随机种子回放操作，就能查看规则层的结果。画面可以由卡片自己绘制，也可以交给游戏引擎适配。

## 安装到卡片

登录可访问组件目录的账号，再运行 `hearthroom component add --help`，确认 CLI 支持组件命令。在沙箱卡片目录的上一级运行。请把 `my-game` 改成你的文件夹名称。

```sh
hearthroom component add official/game-core --dir my-game
hearthroom component verify my-game
```

`hearthroom.lock.json` 会保存选定的版本和安装位置。把它随卡片一起保留，其他开发者就能安装同一版本。

## 试跑一次操作

请使用 Node.js 24 或更新版本。将示例保存为 `my-game/demo-counter.mjs`。本地用空对象代替 SDK，先独立检查计数逻辑。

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

运行后，终端会输出 `1`。

```sh
node my-game/demo-counter.mjs
```

## 接入卡片

沙箱会向卡片启动函数提供 SDK，建卡流程会生成查询素材地址所需的清单。把两者传给 `createGame(definition, sdk, { assetManifest })`。[港口卡启动示例](../../cards/harbor/launch.mjs)

用 `game.on('state:change', () => render(game.state))` 在操作或恢复后刷新界面。启用存档时，等 `await game.save.restore()` 返回 `true` 再恢复操作。玩家确认新开一局时调用 `game.save.startNew()`，返回 `true` 后再接受输入。

| 接口 | 适合用来 |
| --- | --- |
| `game.dispatch(name, args)`、`game.state` | 校验并执行操作，读取更新后的状态。 |
| `game.log()`、`game.replay(log)`、`hashState(state)` | 从同一起点回放操作，比对结果状态。回放会返回可检查的状态。 |
| `game.turn.plan(steps)`、`game.turn.run(quote, { maxCharge })` | 给玩家查看预计积分和上限，确认后再执行。上限包含已配置的格式修复重问。 |
| `game.save.restore()`、`game.save.checkpoint()` | 恢复当前对话的进度，或保存检查点。 |
| `game.assets.url(key)`、`game.assets.preload(group)` | 查找清单中的素材地址，或预加载一组素材。 |

## 使用限制

- 状态与命令参数要能存为 JSON。在命令处理函数中从 `ctx.rng` 取随机数，保证操作能够复现。
- 付费回合需要可写的存档、已核对的当前对话进度，以及该步骤所用的 SDK 能力。送出结果无法确认时保留待核对状态，由玩家点击核对后调用 `game.turn.resume({ manual: true })`。
- 机密信息应留在模型输入之外。涉及隐藏状态的步骤可以设置 `replay: 'none'`，只向模型提供本步需要的信息。
- 存档容量有限。发现其他页面有更新进度或当前进度无法核对时，根据 `game.locked` 提示玩家刷新网页，或离开后再进入这张卡片。

完整的启动、付费回合和恢复流程见以下文件。[接入指南](./AGENTS.md) · [TypeScript 类型](../../contracts/game.d.ts)
