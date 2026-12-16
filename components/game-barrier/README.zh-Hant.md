# 遊戲擋板與回到遊戲

遊戲卡不該自己硬扛的幾種狀況，交給這個組件。呼叫一次，就能得到這些畫面：
- 這個站台不能玩時的說明；
- 主對話那一步沒有完成時的對話框；
- 從對話紀錄還原進度的選項；
- 玩家離開舞台（遊戲佔滿整頁的畫面）後，輸入列上方的「回到遊戲」；
- 一顆回到對話的按鈕（全頁舞台會蓋住站台自己的返回鍵）。

所有畫面都有繁中、簡中、英、日、韓五種語言，顏色跟著對話頁的主題走。

## 什麼時候用

用 `official/game-core` 做、會開全頁舞台的遊戲卡，建議都裝：全頁舞台會蓋住站台的返回鍵，沒有它，玩家就沒有路回到對話。它處理的是這些情況：

- 站台缺少遊戲需要的能力，例如額外 AI 呼叫。
- 某一回合的主對話訊息失敗，或不確定有沒有送出。
- 玩家回溯、分支或切換對話之後，這段對話沒有存檔。
- 玩家關掉舞台，想接著玩。

## 安裝

```sh
hearthroom component add official/game-barrier --dir my-game
hearthroom media manifest my-game
```

會一併裝上 `official/game-core`。在素材清單裡替 `dist/index.mjs` 改個短鍵名，例如 `barrier`。

## 最小範例

```js
const { createBarrier } = await import(url('barrier'));

const barrier = createBarrier({
  sdk, game, root,                          // root：你在舞台裡、有定位的元素
  mount: () => adapter.mount(host, game),   // 玩家回來時會再呼叫一次
  unmount: () => adapter.unmount(),
  onNewGame: () => startNewGame(),          // 有了它才會提供從對話紀錄還原
});
header.prepend(barrier.closeButton({ onClose: saveDraft }));

await game.save.restore();
await barrier.whenPlayable();               // 站台不能玩時會在這裡等
await adapter.mount(host, game);
barrier.mounted();
```

擋板要在 `game.save.restore()` 與 `game.turn.resume()` 之前建立，因為重新整理時可能碰上還在進行中的主對話步驟。

## 介面

`createBarrier(options)` 的選項：

| 選項 | 意思 |
|---|---|
| `sdk`、`game`、`root` | 沙箱 sdk、遊戲，以及你在舞台裡的元素。面板會蓋在 `root` 上 |
| `mount()`、`unmount()` | 把引擎放上畫面、從畫面拿掉 |
| `onNewGame()` | 選填。在這段對話開新的一局；遊戲核心拒絕開局時回傳 `false` |
| `onRetry()` | 選填。主對話那一步沒送出時，多一顆「再試一次」 |
| `needs` | 遊戲需要的能力，預設 `['contexts']`；只用主對話的卡傳 `[]` |
| `canRestore()` | 選填，卡片自己的鎖：回傳 false 就先不提供還原 |
| `onStripChange(height)` | 頂端的還原提示條出現或消失時呼叫 |
| `text` | 覆寫匯出的 `BARRIER_TEXT` 裡任何一句 |

回傳的擋板：

| 成員 | 作用 |
|---|---|
| `whenPlayable()` | 站台可以玩這張卡之後才 resolve |
| `mounted()` | 告訴擋板引擎已經在畫面上 |
| `closeButton({ className, onClose })` | 回傳一顆回到對話的按鈕。點下去會先執行 `onClose`，再關掉舞台、收起引擎 |
| `offerRestore()`／`offerHistoryRestore()` | 手動叫出還原對話框或還原提示條 |
| `blocked`、`restoreOffered` | 目前的狀態 |

玩家會看到的畫面：
- **A**（站台不能玩）：整頁說明，附一顆回到對話的按鈕。
- **B**（主對話那一步沒有完成）：對話框附「回到遊戲」；沒送出的情況另有「再試一次」。
- **R**（這段對話沒有存檔）：「從對話紀錄還原」或「開新的一局」。
- **提示條**：對話紀錄裡可能有先前進度時，頂端一條不打擾的提示。
- **回到遊戲**：舞台關掉後，輸入列上方的入口。

每一種整頁面板左上角也都有回到對話的按鈕；面板蓋住卡片時，卡片自己的關閉鍵會先藏起來。

## 限制

- `root` 必須有定位（`relative` 或 `absolute`）。
- 額外 AI 呼叫的步驟不會跳出擋板，結果請寫在卡片自己的狀態列；只有結算為零的步驟才能說是免費。
- 傳了 `onNewGame`，還原就歸擋板管：不要再顯示自己的「沒有存檔」面板，也不要在自動流程裡從對話紀錄還原。
- 遊戲核心上鎖時（`newer_progress`、`progress_unverified`），擋板會收回還原選項；卡片只顯示請玩家重新整理的那句話，不放重新整理按鈕。
- 想讓提示條出現在你的頁首下方，在 `root` 設定 `--hr-game-strip-top`。
- 卡片自己呼叫 `sdk.stage.close()` 時，平台不會送出 `stage:close`。請用 `closeButton`，它會做同樣的收尾。
- 擋板會在 `document.head` 加一份全域樣式 `#hr-game-barrier-css`。
