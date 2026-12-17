# 聊天檢定與視覺擲骰卡片

`official/chat-check-roll` 為文字冒險與 TRPG 卡片提供確定性屬性檢定（`d20`、`d100` CoC、`2d6` PbtA 與對抗／自訂查表）。程式在資訊防火牆內先算出真實成敗、播完擲骰動畫，再把不可篡改的檢定結果送給模型演出，根治 AI 放水。

## 怎麼跟 AI 許願用上它

- 「把 `official/chat-check-roll` 裝進我的調查團卡，遇到撬鎖或理智檢定時彈出真實 d100 骰子卡、隱藏難度不外洩，只把算完的結果送回聊天讓守密人演。」
- 「幫我把 `official/chat-check-roll` 接上 `official/sfx-synth` 和 `official/game-juice`，大成功閃金光播號角、大失敗震動畫面。」

## 什麼時候用／什麼時候不用

- **適合用**：聊天冒險或跑團卡需要視覺擲骰檢定（`d20`、`d100`、`2d6`、對抗表）、優勢／劣勢修正，以及把隱藏難度和未觸發陷阱留在腳本內的資訊防火牆。
- **不必用**：只需要無畫面純數學隨機（掉寶權重、保底、牌堆、純骰子公式）時，直接裝 `official/game-rng-kit`。

## 安裝與最小範例

```sh
hearthroom component add official/chat-check-roll --dir my-card
hearthroom media manifest my-card
```

```js
const { createCheckRoller } = await import(url('chat-check-roll'));

const roller = createCheckRoller({
  seed: 'antiques-night-1',
  sdk,
  sfx,   // 選配：official/sfx-synth
  juice, // 選配：official/game-juice
});

roller.mount(container, {
  label: '撬鎖',
  system: 'd20',
  stat: 3,
  statLabel: '敏捷',
  modifiers: [{ label: '生鏽開鎖器', value: -1 }],
  dc: 14,
  firewall: true,
  triggers: {
    success: { effect: '門鎖應聲打開' },
    failure: { effect: '未觸發陷阱' },
    critFailure: { effect: '觸發毒針陷阱', stateDelta: { hp: -4 } },
  },
}, {
  onRoll: ({ internal }) => applyLocalState(internal.stateDelta),
});
```

## 支援檢定規則與 API 速查

| 規則 | 內建能力 |
|---|---|
| `d20` | 1d20、優勢（`2d20kh1`）、劣勢（`2d20kl1`）、自然 20／1 大成功與大失敗、可選 `partialMargin`。 |
| `d100` | CoC 七版向下檢定、常規／困難／極難門檻、獎勵／懲罰十位骰（`0..3`）、技能 `<50` 96–100 大失敗、`>=50` 100 大失敗。 |
| `2d6` | PbtA 區間（`6-`／`7–9`／`10+`）、優勢（`3d6kh2`）、劣勢（`3d6kl2`）、可選 `12+`／`2` 極端判定。 |
| `opposed` | 與隱藏對手的對抗擲骰（`opponentExpr`＋`opponentStat`），或自訂區間查表（`table`）。 |

- `resolveCheck(spec, { rng?, seed?, locale?, copy? })` — 純函式確定性檢定引擎，回傳 `{ publicResult, promptText, internal }`。
- `formatCheckPrompt(resolution, { locale?, copy?, marginMode? })` — 五語檢定摘要產生器（支援 `'exact' | 'band' | 'none'`）。
- `mountCheckCard(options)` — 渲染跟隨 `--chat-*` 深淺主題與 `prefers-reduced-motion` 的視覺擲骰卡片，點擊送出按鈕於同步手勢內呼叫 `sdk.message.send`。
- `createCheckRoller(options)` — 統一管理單一確定性隨機流、純公開檢定紀錄與掛載卡片。

## 防火牆與隱私邊界

- 預設啟用 `firewall: true`：隱藏 `dc`、`threshold`、`opponentStat`、自訂 `table` 與未命中的 `triggers` 只保留在 `internal`，絕不寫入 `publicResult`、重播狀態或 `promptText`。
- 不讀取卡片未公開設定或世界書，也不自行發起 AI 呼叫。
