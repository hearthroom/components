# 聊天检定与视觉掷骰卡片

`official/chat-check-roll` 为文字冒险与 TRPG 卡片提供确定性属性检定（`d20`、`d100` CoC、`2d6` PbtA 与对抗／自定义查表）。代码在信息防火墙内先算出真实成败、播完掷骰动画，再把不可篡改的检定结果发给模型演出，根治 AI 放水。

## 怎么跟 AI 许愿用上它

- “把 `official/chat-check-roll` 装进我的调查团卡，遇到撬锁或理智检定时弹出真实 d100 骰子卡、隐藏难度不外泄，只把算完的结果发回聊天让守密人演。”
- “帮我把 `official/chat-check-roll` 接上 `official/sfx-synth` 和 `official/game-juice`，大成功闪金光播号角、大失败震动画面。”

## 什么时候用／什么时候不用

- **适合用**：聊天冒险或跑团卡需要视觉掷骰检定（`d20`、`d100`、`2d6`、对抗表）、优势／劣势修正，以及把隐藏难度和未触发陷阱留在脚本内的信息防火墙。
- **不必用**：只需要无画面纯数学随机（掉落权重、保底、牌堆、纯骰子公式）时，直接装 `official/game-rng-kit`。

## 安装与最小示例

```sh
hearthroom component add official/chat-check-roll --dir my-card
hearthroom media manifest my-card
```

```js
const { createCheckRoller } = await import(url('chat-check-roll'));

const roller = createCheckRoller({
  seed: 'antiques-night-1',
  sdk,
  sfx,   // 可选：official/sfx-synth
  juice, // 可选：official/game-juice
});

roller.mount(container, {
  label: '撬锁',
  system: 'd20',
  stat: 3,
  statLabel: '敏捷',
  modifiers: [{ label: '生锈开锁器', value: -1 }],
  dc: 14,
  firewall: true,
  triggers: {
    success: { effect: '门锁应声打开' },
    failure: { effect: '未触发陷阱' },
    critFailure: { effect: '触发毒针陷阱', stateDelta: { hp: -4 } },
  },
}, {
  onRoll: ({ internal }) => applyLocalState(internal.stateDelta),
});
```

## 支持检定规则与 API 速查

| 规则 | 内置能力 |
|---|---|
| `d20` | 1d20、优势（`2d20kh1`）、劣势（`2d20kl1`）、自然 20／1 大成功与大失败、可选 `partialMargin`。 |
| `d100` | CoC 七版向下检定、常规／困难／极难门槛、奖励／惩罚十位骰（`0..3`）、技能 `<50` 96–100 大失败、`>=50` 100 大失败。 |
| `2d6` | PbtA 区间（`6-`／`7–9`／`10+`）、优势（`3d6kh2`）、劣势（`3d6kl2`）、可选 `12+`／`2` 极端判定。 |
| `opposed` | 与隐藏对手的对抗掷骰（`opponentExpr`＋`opponentStat`），或自定义区间查表（`table`）。 |

- `resolveCheck(spec, { rng?, seed?, locale?, copy? })` — 纯函数确定性检定引擎，返回 `{ publicResult, promptText, internal }`。
- `formatCheckPrompt(resolution, { locale?, copy?, marginMode? })` — 五语检定摘要生成器（支持 `'exact' | 'band' | 'none'`）。
- `mountCheckCard(options)` — 渲染跟随 `--chat-*` 深浅主题与 `prefers-reduced-motion` 的视觉掷骰卡片，点击发送按钮于同步手势内调用 `sdk.message.send`。
- `createCheckRoller(options)` — 统一管理单一确定性随机流、纯公开检定记录与挂载卡片。

## 防火墙与隐私边界

- 默认启用 `firewall: true`：隐藏 `dc`、`threshold`、`opponentStat`、自定义 `table` 与未命中的 `triggers` 只保留在 `internal`，绝不写入 `publicResult`、重播状态或 `promptText`。
- 不读取卡片未公开设定或世界书，也不自行发起 AI 调用。
