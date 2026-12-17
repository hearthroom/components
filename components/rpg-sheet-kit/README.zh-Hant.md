# RPG 背包、關係與任務帳本

`official/rpg-sheet-kit` 幫文字冒險、跑團與混合遊戲卡備齊一整套角色帳本：支援數量疊加、消耗與裝備加成的背包；支援精確值、隱藏區間與模糊估計的多角色多維關係儀表；以及帶步驟清單、倒數期限與橫向日程時間軸的任務帳本。

點一下背包裡的道具或進行中的任務，會把可編輯的行動草稿填入對話輸入框（`sdk.input`）並自動聚焦，不會替玩家偷送訊息。純資料核心零 DOM 與第三方依賴、不呼叫 AI，介面內建五種語言並跟隨對話頁深淺色主題。

**什麼時候用**：想在文字冒險、懸疑調查、宮廷養成或跑團卡裡管好道具、裝備加減成、人物好感與限時任務，不想靠模型在聊天氣泡裡自己算帳時。

## 安裝

```sh
hearthroom component add official/rpg-sheet-kit --dir my-card
hearthroom media manifest my-card
```

跑完第二行後，在素材清單裡幫 `dist/index.mjs` 取個短鍵名（例如 `rpg-sheet-kit`）。

## 最小範例

```js
const { createRpgSheet, createRpgSheetPanel } = await import(url('rpg-sheet-kit'));

const sheet = createRpgSheet({
  stats: [
    { id: 'hp', label: '體力', value: 18, min: 0, max: 20, tone: 'positive' },
    { id: 'san', label: '理智', value: 64, min: 0, max: 99, tone: 'warn' },
  ],
  inventory: {
    items: [
      { id: 'copper-key', name: '銅鑰匙', qty: 1, category: '線索', actionDraft: '我拿出{name}試探地下室門鎖。' },
      { id: 'tonic', name: '鎮靜劑', qty: 2, category: '消耗品', consumable: true, actionDraft: '我服下一瓶{name}穩住心神。' },
      { id: 'coat', name: '長大衣', qty: 1, category: '裝備', slot: 'armor', modifiers: { def: 2 } },
    ],
  },
  relations: {
    axes: [
      {
        id: 'trust',
        label: '信任',
        min: 0,
        max: 100,
        display: 'band',
        bands: [
          { min: 0, max: 39, label: '戒備', tone: 'danger' },
          { min: 40, max: 69, label: '觀望', tone: 'mid' },
          { min: 70, max: 100, label: '交心', tone: 'high' },
        ],
      },
      { id: 'favor', label: '揣測好感', min: 0, max: 100, display: 'fuzzy', fuzzRadius: 10 },
    ],
    characters: [
      { id: 'lin', name: '林掌櫃', role: '古董店老闆', values: { trust: 58, favor: 63 } },
    ],
    meters: [
      {
        id: 'tension',
        title: '局勢張力',
        segments: [
          { label: '安全', value: 45, tone: 'positive' },
          { label: '疑雲', value: 35, tone: 'warn' },
          { label: '異變', value: 20, tone: 'danger' },
        ],
      },
    ],
  },
  quests: {
    timeline: {
      title: '雨夜調查日程',
      currentIndex: 1,
      nodes: [{ label: '入店' }, { label: '搜證' }, { label: '對質' }, { label: '破曉' }],
    },
    quests: [
      {
        id: 'cellar',
        title: '查明古董店地下室',
        priority: 'main',
        steps: [
          { id: 's1', label: '取得銅鑰匙', status: 'past' },
          { id: 's2', label: '打開地下室門鎖', status: 'now' },
        ],
        countdown: { remaining: 3, total: 5, unit: '回合', onExpire: 'fail' },
      },
    ],
  },
}, { locale: sdk?.user?.get?.()?.locale });

const panel = createRpgSheetPanel({ container: sheetHost, sheet, sdk });
```

## API

### 純資料核心（零 DOM 依賴）

| 匯出 | 說明 |
|---|---|
| `createRpgSheet(initial?, options?)` | 整合 `stats`、`inventory`、`relations` 與 `quests` 的角色表核心；提供 `getSnapshot()`／`loadSnapshot(snap)`、`getPublicSummary()`、`setStat()`／`adjustStat()` 與 `onChange(fn)`。 |
| `createInventory(initial?, options?)` | 背包與裝備管理：`add`、`remove`、`consume`、`setQty`、`equip`、`unequip`、`isEquipped`、`getEquipped`、`getModifiers`、`formatActionDraft`、`get`、`list`、`count`、`totalQty`、`toJSON`／`fromJSON`、`onChange`。 |
| `createRelations(initial?, options?)` | 多角色多維關係：`defineAxis`、`setCharacter`、`removeCharacter`、`setValue`、`adjust`（含 `crossedBand` 跨區間通知）、`getExactValue`、`getPublicView`、`listPublicViews`、`setMeters`／`getMeters`、`toJSON`／`toPublicJSON`／`fromJSON`、`onChange`。 |
| `createQuestLedger(initial?, options?)` | 任務與倒數時間軸：`addQuest`、`updateQuest`、`removeQuest`、`advanceStep`、`setStepStatus`、`completeQuest`、`failQuest`、`tickCountdown`、`formatActionDraft`、`setTimeline`、`advanceTimeline`、`getTimeline`、`getQuest`、`listQuests`、`toJSON`／`fromJSON`、`onChange`。 |
| `normalizeSegments(segments)` | 將多段陣營或張力數值正規化為總和 100% 的比例段。 |
| `fillInputDraft(sdk, text, options?)` | 透過 `sdk.input`（支援 `set`／`append`／`insert`）填入草稿並聚焦，絕不自動送出訊息；遇到輸入法組字中會安全回報而不報錯。 |

### 介面面板與獨立元件

| 匯出 | 說明 |
|---|---|
| `createRpgSheetPanel(options)` | 建立含背包、關係、任務三頁籤與數值列的響應式面板；回傳 `{ root, render, setTab, getTab, setFeedback, destroy }`。 |
| `renderCrossingMeter(doc, meter)` | 單獨渲染多段橫向分區比例條。 |
| `renderTimelineTrack(doc, timeline)` | 單獨渲染 `past`／`now`／`future` 日程時間軸。 |
| `SHEET_CSS_VARS`、`SHEET_TEXT`、`sheetLocale`、`formatCopy` | 主題變數清單與五語文案工具。 |

## 自訂外觀

在卡片根元素或任一父元素設定 `--hr-sheet-*` 即可換色；未設定的變數會自動跟隨對話頁 `--chat-*` 深淺色主題。

```css
.my-sheet {
  --hr-sheet-bg: #121722;
  --hr-sheet-surface: #1b2232;
  --hr-sheet-fg: #f3f0e6;
  --hr-sheet-muted: #98a4bc;
  --hr-sheet-border: #2c3852;
  --hr-sheet-accent: #f0a848;
  --hr-sheet-positive: #34b37e;
  --hr-sheet-warn: #e5a03b;
  --hr-sheet-danger: #e5484d;
  --hr-sheet-radius: 10px;
}
```

## 常見問題

**為什麼點背包裡的道具只會填入輸入框，不直接送出？**
玩家常會在動作後補一句台詞或微調做法；先填進輸入框並聚焦，既省打字又不會誤觸送出。

**`band` 和 `fuzzy` 模式怎麼確保不劇透真實數值？**
`band` 模式只在畫面與 `getPublicSummary()` 輸出區間名稱與階段格點；`fuzzy` 模式會把同一個量化桶裡的相鄰分數對應到完全相同的估計範圍與光帶位置，檢視畫面也不會反推出精確整數。

**怎麼對接存檔與對話回溯？**
在 `sheet.onChange()` 裡把 `sheet.getSnapshot()` 存進 `sdk.save`（或同步層），回溯或重開時呼叫 `sheet.loadSnapshot(saved)` 即可還原並自動重繪；要給主對話模型看狀態摘要時，請傳 `sheet.getPublicSummary()`。
