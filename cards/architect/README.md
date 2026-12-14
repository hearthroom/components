# 別把房間倒過來

遊戲卡使用 Three.js 與素材庫。第一間預寫，過門時以三次 judge 和一次 inspect 結算。格子、計分、預言、求救和重播都由遊戲規則決定。自由輸入與模型回覆只作文字或經驗證的積木資料，不當作程式碼。建築師只讀本卡指定的操作與對賭紀錄，關閉角色人設、玩家世界書與聊天歷史。

在 components 安裝鎖定相依項目後，於本目錄執行下列指令。

- `npm test` 測試房間、報價、存讀檔與付費失敗。使用合成 SDK，不開啟真實付費批次。
- `npm run build` 使用支援 `--card` 與擋板的共用建卡腳本，輸出至 `build/card`。
- `node qa/server.mjs` 只在本機提供合成環境。先執行建卡，伺服器直接載入建卡產物和共用擋板。查詢參數 lang 可選 zh-Hant、zh-Hans、en、ja 或 ko。mode 支援 invalid、malformed、text、unknown、recover、missing、insufficient、denied。按 Escape 模擬離開舞台。

上下左右滑動分別為倒置、前翻、左轉、右轉，另有後翻按鈕。鍵盤聚焦棋盤後使用方向鍵或空白鍵。第一間上滑再右轉可過關。停下十五秒可按求救，仍須確認過門費用。

uiRole: core
statusOverheadThreshold: 15%

操作、報價和結局都在舞台內。主要對話無須輸出重複的狀態區塊，沿用檢查器的 15% 提醒門檻。
