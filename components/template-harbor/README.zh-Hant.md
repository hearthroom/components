# 港口範本

用遊戲核心做的一個完整小遊戲。玩家在 6×6 的海面上開船、撿貨箱、回港賣掉，在燃料用完前賺到 10 金幣就贏。每一段航程，由 AI 扮演的港務長決定天氣。

這是拿來讀、拿來抄的範本，篇幅不長，示範了指令、事件、用種子產生的隨機貨箱、一個 AI 步驟（它的回答跟其他指令一樣要過檢查），以及 AI 沒給出有效回答時接手的規則。

## 什麼時候用

- 第一次做遊戲卡，想要一個能動的起點。
- 想看 AI 呼叫怎麼放進回合裡，又不讓遊戲卡在等 AI。
- 在測試站台、適配層或發布流程，需要一個會用到存檔、還原與付費步驟的短遊戲。

## 安裝

```sh
hearthroom component add official/template-harbor --dir my-game
hearthroom media manifest my-game
```

會一併裝上 `official/game-core`。要有畫面，再加上 `official/engine-phaser` 或 `official/engine-three`；兩者都附 `dist/templates/harbor.mjs`，把這個遊戲和它的場景放在同一個模組裡。

港務長需要一個額外 AI 呼叫的設定和一個工具：
- 把 `templates/contexts/harbormaster.json` 和它的預設檔複製到卡片的 `contexts/`；
- 把 `templates/tools.json` 裡的工具加進 `card.json` 的 `tools`。

## 最小範例

```js
const { createGame } = await import(url('core'));
const { harbor, harborScene } = await import(url('engine/harbor'));   // dist/templates/harbor.mjs
const { createPhaserAdapter } = await import(url('engine/adapter'));
const Phaser = (await import(url('engine/phaser'))).default;

const game = createGame(harbor, sdk, { assetManifest: MANIFEST });
await game.save.restore();          // 沒有存檔時，場景會自己開新局
sdk.stage.open('full');
const adapter = createPhaserAdapter({ Phaser, sdk, scene: harborScene({ boatKey: 'boat', crateKey: 'crate' }) });
await adapter.mount(sdk.stage.el(), game);
```

完整的啟動規則（狀態列、付費的天氣預報步驟、擋板）請看本倉庫的 `cards/harbor/launch.mjs`。

## 介面

`dist/harbor.mjs` 匯出：
- `harbor`，遊戲定義；
- `SIZE`、`DOCK`、`GOAL`；
- `crateCells(state)`。

| 指令 | 來源 | 效果 |
|---|---|---|
| `start` | 系統 | 新的海面：船停在碼頭、30 單位燃料、貨箱 |
| `move` | 玩家 | `{ dir: 'n' \| 's' \| 'e' \| 'w' }`，走一格。耗 1 單位燃料，暴風時耗 2；起霧時最多載兩箱 |
| `dock` | 玩家 | 在碼頭賣掉貨物（風平浪靜時價格加倍），補 4 單位燃料 |
| `weather` | 模型或系統 | `{ kind: 'calm' \| 'fog' \| 'storm', line? }`，決定下一段的天氣，可附港務長的一句話 |

遊戲會發出這些事件：

| 事件 | 時機 |
|---|---|
| `harbor:started` | 新的海面準備好了 |
| `boat:moved` | 船走了一格 |
| `crate:picked` | 船撿到一個貨箱 |
| `cargo:sold` | 在碼頭賣掉了貨物 |
| `harbor:over` | 這局贏了或輸了 |
| `weather:changed` | 下一段的天氣變了 |

天氣預報這一步會請 `harbormaster` 呼叫 `weather` 工具。工具的參數格式就是 `weather` 指令的格式，所以遊戲核心檢查模型的回答，跟檢查其他指令一樣。

## 限制

- 天氣預報是付費的模型呼叫，執行前要先讓玩家看到費用；範本本身不會自行扣點。
- 模型沒給出有效回答時，改由規則依金幣數輪換天氣，遊戲不會卡在等模型。
- 遊戲需要額外 AI 呼叫的能力。站台沒有這項能力時，`official/game-barrier` 會顯示「目前無法遊玩」。
- 範例啟動規則裡的文字是英文與繁中的暫用文案，正式的卡請自己寫。
