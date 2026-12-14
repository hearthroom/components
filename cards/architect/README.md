# 別把房間倒過來

遊戲卡使用 Three.js 與素材庫。第一間預寫，過門時以三次 judge 和一次 inspect 結算。格子、計分、預言、求救和重播都由遊戲規則決定。自由輸入與模型回覆只作文字或經驗證的積木資料，不當作程式碼。建築師只讀本卡指定的操作與對賭紀錄，關閉角色人設、玩家世界書與聊天歷史。

在 components 安裝鎖定相依項目後，於本目錄執行下列指令。

- `npm test` 測試房間、報價、存讀檔與付費失敗。使用合成 SDK，不開啟真實付費批次。
- `npm run build` 使用支援 `--card` 與擋板的共用建卡腳本，輸出至 `build/card`。
- `node qa/server.mjs` 只在本機提供合成環境。先執行建卡，伺服器直接載入建卡產物和共用擋板。查詢參數 lang 可選 zh-Hant、zh-Hans、en、ja 或 ko。mode 支援 invalid、malformed、text、unknown、recover、missing、insufficient、denied、limited-quote（估價未附秒數）、paused-open（開預算暫停）、limited-run（呼叫被限流）、paused-check（核對被暫停，再次手動核對被限流）。按 Escape 模擬離開舞台。

上下左右滑動分別為倒置、前翻、左轉、右轉，另有後翻按鈕。鍵盤聚焦棋盤後使用方向鍵或空白鍵。第一間上滑再右轉可過關。停下十五秒可按求救。點標題列的收尾，或在門前直接選擇免費結束，就能看本機報告。未完成的房間不計分。

要請建築師出手時，門前顯示核心回傳的預估與上限。上限包含一次格式修復，無效回應不判玩家食言。核對只取回同一筆已受理的請求。步驟設為 replay: none，模型只讀過門所需的摘要，遊戲的重播命令保留在本機存檔。

uiRole: core
statusOverheadThreshold: 15%

操作、報價和結局都在舞台內。主要對話無須輸出重複的狀態區塊，沿用檢查器的 15% 提醒門檻。
