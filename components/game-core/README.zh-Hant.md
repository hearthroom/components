# 遊戲核心

遊戲核心負責沙箱遊戲的規則。你定義開局狀態和指令，例如撿一枚代幣或結束回合。核心會驗證每次操作、更新 JSON 狀態，並通知畫面發生了什麼事。

## 什麼時候用

當按鈕、鍵盤操作和模型的工具呼叫都應遵循同一套規則時，就可以使用核心。遇到難以重現的錯誤，也能用同一個起始狀態和亂數種子回放操作，找出是規則還是畫面出了問題。畫面由你的卡片提供，可以直接使用 DOM，也可以搭配遊戲引擎適配。

## 安裝到卡片

先登入可存取組件目錄的帳號，再用 `hearthroom component add --help` 確認 CLI 支援組件指令。從沙箱卡片資料夾的上一層執行，將 `my-game` 換成你的資料夾名稱。

```sh
hearthroom component add official/game-core --dir my-game
hearthroom component verify my-game
```

CLI 會把安裝版本和目錄寫入 `hearthroom.lock.json`。請把這份檔案和卡片留在一起，方便其他人使用同一個組件版本。

## 試跑一次操作

需使用 Node.js 24 或更新版本。把以下範例存成 `my-game/demo-counter.mjs`。本機用空物件代替 SDK，即可試跑計數規則。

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

執行後，終端機會顯示 `1`。

```sh
node my-game/demo-counter.mjs
```

## 接到卡片的畫面

卡片啟動時由沙箱提供 SDK，建卡流程會提供用來查素材網址的清單。呼叫 `createGame(definition, sdk, { assetManifest })` 時把兩者傳入。[港口卡啟動範例](../../cards/harbor/launch.mjs)

用 `game.on('state:change', () => render(game.state))` 在操作或還原後更新畫面。若遊戲支援存檔，等 `await game.save.restore()` 回傳 `true` 再開放操作。玩家確認開新局時呼叫 `game.save.startNew()`，回傳 `true` 才開放操作。

| 介面 | 用途 |
| --- | --- |
| `game.dispatch(name, args)`、`game.state` | 驗證並執行操作，再讀取更新後的狀態。 |
| `game.log()`、`game.replay(log)`、`hashState(state)` | 從相同起點回放操作並比對狀態。回放會傳回可檢查的狀態。 |
| `game.turn.plan(steps)`、`game.turn.run(quote, { maxCharge })` | 先顯示預估積分與上限，玩家確認後再執行。上限已包含設定的格式修復重問。 |
| `game.save.restore()`、`game.save.checkpoint()` | 讀取目前對話的進度，或存下一個檢查點。 |
| `game.assets.url(key)`、`game.assets.preload(group)` | 取得清單裡的素材網址，或預載一組素材。 |

## 使用限制

- 狀態和指令參數要能存成 JSON。需要亂數時，在指令處理程式裡使用 `ctx.rng`，回放才能得到相同結果。
- 付費回合需要可寫的存檔、經核對的當前對話進度及該步驟使用的 SDK 能力。送出結果不明時保留尚未確認的狀態，等玩家按下核對再呼叫 `game.turn.resume({ manual: true })`。
- 請把機密資訊留在模型輸入以外。含隱藏資訊的步驟可設定 `replay: 'none'`，並只傳入模型需要知道的資訊。
- 存檔容量有限。核心發現較新進度或無法核對時，依 `game.locked` 提示玩家重新整理網頁，或離開後再進入這張卡片。

啟動流程、付費回合和存檔還原的接法見下列文件。[整合指南](./AGENTS.md) · [TypeScript 型別](../../contracts/game.d.ts)
