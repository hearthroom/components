# 港口模板

这是基于游戏核心制作的一个完整小游戏。玩家在 6×6 的海面上开船、收集货箱、回码头卖掉，在燃料耗尽前攒到 10 金币就获胜。每段航程由 AI 扮演的港务长决定一次天气。

这个模板是用来阅读和照抄的。文件不长，演示了命令、事件、用种子生成的随机货箱、一个 AI 步骤（它的回答和其他命令一样要经过校验），以及 AI 没有给出有效回答时接手的规则。

## 适用场景

- 第一次做游戏卡，需要一个能跑起来的起点。
- 想了解 AI 调用怎样放进回合里，同时不让游戏卡在等待 AI 上。
- 正在测试站点、适配层或发布流程，需要一个会用到存档、还原和付费步骤的短小游戏。

## 安装

```sh
hearthroom component add official/template-harbor --dir my-game
hearthroom media manifest my-game
```

同时会安装 `official/game-core`。需要画面时，再添加 `official/engine-phaser` 或 `official/engine-three`。两者都附带 `dist/templates/harbor.mjs`，在同一个模块里包含这个游戏和对应的场景。

港务长需要一个额外 AI 调用的配置和一个工具：
- 把 `templates/contexts/harbormaster.json` 和它的预设复制到卡片的 `contexts/`；
- 把 `templates/tools.json` 里的工具添加到 `card.json` 的 `tools` 中。

## 最小示例

```js
const { createGame } = await import(url('core'));
const { harbor, harborScene } = await import(url('engine/harbor'));   // dist/templates/harbor.mjs
const { createPhaserAdapter } = await import(url('engine/adapter'));
const Phaser = (await import(url('engine/phaser'))).default;

const game = createGame(harbor, sdk, { assetManifest: MANIFEST });
await game.save.restore();          // 没有存档时，场景会自动开始新的一局
sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate' }) });
await adapter.mount(sdk.stage.el(), game);
```

完整的启动规则（包括状态栏、付费的天气预报步骤和挡板）见本仓库的 `cards/harbor/launch.mjs`。

## 接口

`dist/harbor.mjs` 导出：
- `harbor`，游戏定义；
- `SIZE`、`DOCK` 和 `GOAL`；
- `crateCells(state)`。

| 命令 | 来源 | 效果 |
|---|---|---|
| `start` | 系统 | 生成新的海面：船停在码头，30 单位燃料，若干货箱 |
| `move` | 玩家 | `{ dir: 'n' \| 's' \| 'e' \| 'w' }`，移动一格。消耗 1 单位燃料，暴风雨时消耗 2；起雾时最多装载两个货箱 |
| `dock` | 玩家 | 在码头卖掉货物（风平浪静时价格翻倍），并补充 4 单位燃料 |
| `weather` | 模型或系统 | `{ kind: 'calm' \| 'fog' \| 'storm', line? }`，决定下一段航程的天气，可以附上港务长的一句话 |

游戏会发出这些事件：

| 事件 | 时机 |
|---|---|
| `harbor:started` | 新的海面已准备好 |
| `boat:moved` | 船移动了一格 |
| `crate:picked` | 船收集到一个货箱 |
| `cargo:sold` | 货物在码头卖出 |
| `harbor:over` | 本局获胜或失败 |
| `weather:changed` | 下一段航程的天气发生变化 |

天气预报这一步会让 `harbormaster`（一个额外 AI 调用）调用 `weather` 工具。工具的参数结构就是 `weather` 命令的参数结构，所以游戏核心会像校验其他命令一样校验模型的调用。

## 限制

- 天气预报是付费的模型调用，运行前要先向玩家显示费用。模板本身不会自行扣积分。
- 模型没有给出有效调用时，由规则根据金币数轮换天气。游戏不会等待模型。
- 游戏需要额外 AI 调用（`contexts`）这项能力。在不支持这项能力的站点上，`official/game-barrier` 会显示“目前无法游玩”。
- 示例启动规则里的文字是英文和繁体中文的占位文案。正式的卡片请自己编写。
