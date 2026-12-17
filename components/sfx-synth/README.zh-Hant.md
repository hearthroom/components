# 參數音效引擎（`official/sfx-synth`）

`official/sfx-synth` 讓小遊戲不需要找任何音檔，就能立即擁有 32 組即戰力互動音效與中英文文字描述合成器。整個元件不到 20 KB、不載入 WASM、不發任何網路請求，透過多層瞬態、音樂音程與共振濾波器即時合成聲音，讓點擊、擊打、金幣、翻牌、蓋章與爆炸聽起來像成品遊戲。

## 怎麼跟 AI 許願用上它

寫遊戲卡時，可以直接複製其中一句交給 Agent：

- 「把 `official/sfx-synth` 裝進我的遊戲，幫我接上按鈕點擊、打到怪、暴擊、撿金幣跟過關勝利的音效，連打時加上微幅音高變化。」
- 「用 `official/sfx-synth` 幫我的海關遊戲加上翻牌、蓋章和違禁品警報聲，再幫我用 `describe` 生一個沉重木槌敲擊聲。」

## 什麼時候用、什麼時候不用

- **適合用**：即時互動回饋，例如按鈕點擊、砍怪、受傷、金幣、翻牌、擲骰、施法、蓋章、落槌與警報。
- **不適合用**：會隨劇情張力或等待 AI 自動變化的背景配樂，請改用 `official/adaptive-music`。兩者可以共用同一個 `AudioContext` 同時播放。

## 安裝與最小範例

```sh
hearthroom component add official/sfx-synth --dir my-game
hearthroom media manifest my-game
```

在素材清單裡幫 `dist/index.mjs` 取個短鍵名（例如 `sfx-synth`），接著在遊戲裡載入並使用：

```js
const { createSfxSynth } = await import(game.assets.url('sfx-synth'));

const sfx = createSfxSynth({ volume: 0.85 });
stage.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

sfx.define('slimeHit', sfx.describe('濕潤史萊姆被木棒打到', 'v1'));

game.on('coin', () => sfx.play('coin', { vary: 0.08 }));
game.on('hit', () => sfx.play('slimeHit', { vary: 0.14 }));
sdk.on('dispose', () => sfx.destroy());
```

### 與 `official/adaptive-music` 共用 `AudioContext`

```js
const ctx = new AudioContext();
const music = new SoundEngine(ctx, score, { wasmUrl, workletUrl });
const sfx = createSfxSynth({ audioContext: ctx, destination: music.g.sfx });
// sfx.destroy() 只會斷開自己的節點，不會關閉共用的 AudioContext。
```

## 內建預設一覽（32 組）

### 介面與回饋
| 預設名稱 | 拿來做什麼 |
|---|---|
| `click` | 按鈕點擊與一般選項操作。 |
| `hover` | 游標滑過選項或卡片懸停時的輕柔提示。 |
| `confirm` | 送出決定、購買道具或開局的肯定雙音。 |
| `cancel` | 關閉彈層、取消動作或返回上一頁。 |
| `error` | 條件不符、操作無效或無法放置時的低沉拒絕音。 |
| `alert` | 低血量、危機事件或違禁品查獲的雙段警示。 |
| `typewriter` | 對話逐字輸出或劇本打字機敲擊聲。 |

### 戰鬥與動作
| 預設名稱 | 拿來做什麼 |
|---|---|
| `hit` | 普攻砍中敵人或近身碰撞的扎實打擊聲。 |
| `crit` | 要害命中、破防或高倍傷害的爆發重擊聲。 |
| `hurt` | 玩家扣血、受創或踩中陷阱的受擊聲。 |
| `slash` | 刀劍揮斬或拔刀破空的俐落斬擊聲。 |
| `laser` | 能量光束、雷射射擊或科幻子彈發射聲。 |
| `explosion` | 炸彈引爆、敵人擊破或場景炸裂的震波爆炸聲。 |
| `shield` | 格擋成功、招架彈開或護盾抵擋的金屬迴響。 |
| `whoosh` | 閃避翻滾、衝刺移動或畫面切換的破風聲。 |

### 獎勵與進度
| 預設名稱 | 拿來做什麼 |
|---|---|
| `coin` | 撿到金幣、加分或收租時的清脆雙音。 |
| `pickup` | 拾取藥水、材料或收下戰利品的輕快上揚音。 |
| `powerup` | 吃到增益、技能充能或獲得強化的能量上升音。 |
| `heal` | 回血、淨化狀態或恢復體力的溫暖和聲。 |
| `unlock` | 解鎖新線索、開啟圖鑑或打開新關卡的叮聲。 |
| `levelUp` | 角色升級、技能突破或達成里程碑的號角樂句。 |
| `victory` | 通關獲勝或達成好結局的飽滿勝利號角。 |
| `gameover` | 戰敗、時間到或失敗結局的下降終止音。 |

### 移動、世界與魔法
| 預設名稱 | 拿來做什麼 |
|---|---|
| `jump` | 角色起跳或棋子彈跳的彈性上升音。 |
| `step` | 走路踏步或棋子落格，搭 `{ vary: 0.15 }` 連播不重複。 |
| `splash` | 落水、潑灑液體或史萊姆彈跳的氣泡水花聲。 |
| `magic` | 詠唱施法、啟動咒語或傳送的閃耀魔法聲。 |
| `door` | 門鎖喀嗒接厚重木門開闔或開寶箱聲。 |

### 桌遊、卡牌與裁判
| 預設名稱 | 拿來做什麼 |
|---|---|
| `cardFlip` | 抽牌、翻牌或左右滑卡的紙牌翻動聲。 |
| `diceRoll` | TRPG 檢定或桌遊擲骰的連串滾落碰撞聲。 |
| `stamp` | 海關放行、駁回蓋印或簽到蓋章的紮實落印聲。 |
| `gavel` | 拍賣成交或法庭宣判的厚實木槌落槌聲。 |

## API 速查

| 匯出／方法 | 說明 |
|---|---|
| `createSfxSynth(options?)` | 建立合成器實例。可選參數：`audioContext`、`destination`、`volume`（`0..1`，預設 `0.8`）、`muted`（預設 `false`）、`maxVoices`（並發上限，預設 `8`）。 |
| `sfx.unlock()` | 解鎖處於暫停狀態的 `AudioContext`，請放在玩家點擊或按鍵事件裡呼叫。 |
| `sfx.play(nameOrPatch, opts?)` | 播放預設名稱、自訂名稱或 `SfxPatch`。可選：`volume`（`0..2`）、`pitch`（`0.25..4`）、`pan`（`-1..1`）、`vary`（`0..0.3` 微幅隨機變體）、`cooldownMs`（預設 `30` 毫秒防同幀重疊）。 |
| `sfx.define(name, patch)` | 註冊或覆寫具名自訂音色，遊玩時零延遲呼叫。 |
| `preset(name, seed?)` | 取得內建預設的獨立複本；傳入 `seed` 會產生決定性的微調變體。 |
| `describe(prompt, seed?)` | 本機決定性中英文語意解析器，把形容詞與材質詞直接轉成 `SfxPatch`，零 AI 費用。 |
| `mutate(patch, amount?, seed?)` | 依幅度（`0..1`，預設 `0.15`）回傳新的突變複本，不改動原物件。 |
| `sfx.setVolume(v)`／`sfx.setMuted(on)` | 調整總音量與靜音狀態，可由 `sfx.volume` 與 `sfx.muted` 讀取。 |
| `sfx.activeVoices` | 回傳目前正在發聲的聲部數量（不超過 `maxVoices`）。 |
| `sfx.destroy()` | 停止所有聲部並釋放節點；只有元件自行建立的 `AudioContext` 會被關閉，外部傳入的維持開啟。 |
| `PRESET_NAMES` | 全部 32 個內建預設名稱的唯讀陣列。 |

## 本機試聽頁

在本機啟動靜態伺服器後，用瀏覽器開啟 `components/sfx-synth/demo/audition.html`，即可點播全部 32 組預設、測試連播 `vary`、輸入中英文文字即時生成音效，並驗證與 `official/adaptive-music` 共用 `AudioContext`。
