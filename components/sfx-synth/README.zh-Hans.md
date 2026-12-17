# 参数音效引擎（`official/sfx-synth`）

`official/sfx-synth` 让小游戏无需准备音频文件，就能立刻拥有 32 组即用互动音效和中英文文字描述合成器。整个组件不到 20 KB，不加载 WASM，不发起任何网络请求，通过多层瞬态、音乐音程与共振滤波器实时合成声音，让点击、打击、金币、翻牌、盖章和爆炸听起来像成品游戏。

## 怎么让 AI 帮你用上它

制作游戏卡时，可以直接复制其中一句发给 Agent：

- “把 `official/sfx-synth` 装进我的游戏，帮我接上按钮点击、打到怪、暴击、捡金币和通关胜利的音效，连打时加上微幅音高变化。”
- “用 `official/sfx-synth` 给我的海关游戏加上翻牌、盖章和违禁品警报声，再用 `describe` 生成一个沉重木槌敲击声。”

## 什么时候用、什么时候不用

- **适合用**：即时互动反馈，如按钮点击、攻击、受伤、金币、翻牌、掷骰、施法、盖章、落槌和警报。
- **不适合用**：随剧情张力或等待 AI 自动变化的持续背景配乐，请改用 `official/adaptive-music`。两者可以共用同一个 `AudioContext` 同时播放。

## 安装与最小示例

```sh
hearthroom component add official/sfx-synth --dir my-game
hearthroom media manifest my-game
```

在素材清单中给 `dist/index.mjs` 起一个短键名（例如 `sfx-synth`），然后在游戏代码里加载并调用：

```js
const { createSfxSynth } = await import(game.assets.url('sfx-synth'));

const sfx = createSfxSynth({ volume: 0.85 });
stage.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

sfx.define('slimeHit', sfx.describe('湿润史莱姆被木棒打到', 'v1'));

game.on('coin', () => sfx.play('coin', { vary: 0.08 }));
game.on('hit', () => sfx.play('slimeHit', { vary: 0.14 }));
sdk.on('dispose', () => sfx.destroy());
```

### 与 `official/adaptive-music` 共用 `AudioContext`

```js
const ctx = new AudioContext();
const music = new SoundEngine(ctx, score, { wasmUrl, workletUrl });
const sfx = createSfxSynth({ audioContext: ctx, destination: music.g.sfx });
// sfx.destroy() 只会断开自身节点，不会关闭共用的 AudioContext。
```

## 内置预设一览（32 组）

### 界面与反馈
| 预设名称 | 用途 |
|---|---|
| `click` | 按钮点击和常规选项操作。 |
| `hover` | 光标滑过选项或卡片悬停时的轻柔提示。 |
| `confirm` | 提交决定、购买道具或开局的肯定双音。 |
| `cancel` | 关闭弹窗、取消操作或返回上一页。 |
| `error` | 条件不符、操作无效或无法放置时的低沉拒绝音。 |
| `alert` | 低血量、危机事件或违禁品查获的双段警示。 |
| `typewriter` | 对话逐字输出或剧本打字机敲击声。 |

### 战斗与动作
| 预设名称 | 用途 |
|---|---|
| `hit` | 普攻命中敌人或近身碰撞的扎实打击声。 |
| `crit` | 要害命中、破防或高倍伤害的爆发重击声。 |
| `hurt` | 玩家扣血、受创或踩中陷阱的受击声。 |
| `slash` | 刀剑挥斩或拔刀破空的利落斩击声。 |
| `laser` | 能量光束、激光射击或科幻子弹发射声。 |
| `explosion` | 炸弹引爆、敌人击破或场景炸裂的震波爆炸声。 |
| `shield` | 格挡成功、招架弹开或护盾抵挡的金属回响。 |
| `whoosh` | 闪避翻滚、冲刺移动或画面切换的破风声。 |

### 奖励与进度
| 预设名称 | 用途 |
|---|---|
| `coin` | 捡到金币、加分或收租时的清脆双音。 |
| `pickup` | 拾取药水、材料或收下战利品的轻快上扬音。 |
| `powerup` | 吃到增益、技能充能或获得强化的能量上升音。 |
| `heal` | 回血、净化状态或恢复体力的温暖和声。 |
| `unlock` | 解锁新线索、开启图鉴或打开新关卡的叮声。 |
| `levelUp` | 角色升级、技能突破或达成里程碑的号角乐句。 |
| `victory` | 通关获胜或达成好结局的饱满胜利号角。 |
| `gameover` | 战败、时间到或失败结局的下降终止音。 |

### 移动、世界与魔法
| 预设名称 | 用途 |
|---|---|
| `jump` | 角色起跳或棋子弹跳的弹性上升音。 |
| `step` | 走路踏步或棋子落格，搭配 `{ vary: 0.15 }` 连播不呆板。 |
| `splash` | 落水、泼洒液体或史莱姆弹跳的气泡水花声。 |
| `magic` | 咏唱施法、启动咒语或传送的闪耀魔法声。 |
| `door` | 门锁喀嗒接厚重木门开合或开宝箱声。 |

### 桌游、卡牌与裁判
| 预设名称 | 用途 |
|---|---|
| `cardFlip` | 抽牌、翻牌或左右滑卡的纸牌翻动声。 |
| `diceRoll` | TRPG 检定或桌游掷骰的连串滚落碰撞声。 |
| `stamp` | 海关放行、驳回盖印或签到盖章的扎实落印声。 |
| `gavel` | 拍卖成交或法庭宣判的厚实木槌落槌声。 |

## API 速查

| 导出／方法 | 说明 |
|---|---|
| `createSfxSynth(options?)` | 创建合成器实例。可选参数：`audioContext`、`destination`、`volume`（`0..1`，默认 `0.8`）、`muted`（默认 `false`）、`maxVoices`（并发上限，默认 `8`）。 |
| `sfx.unlock()` | 解锁暂停状态的 `AudioContext`，请在玩家点击或按键事件中调用。 |
| `sfx.play(nameOrPatch, opts?)` | 播放预设名、自定义名或 `SfxPatch`。可选：`volume`（`0..2`）、`pitch`（`0.25..4`）、`pan`（`-1..1`）、`vary`（`0..0.3` 微幅随机变体）、`cooldownMs`（默认 `30` 毫秒防同帧重叠）。 |
| `sfx.define(name, patch)` | 注册或覆盖具名自定义音色，游玩时零延迟调用。 |
| `preset(name, seed?)` | 获取内置预设的独立副本；传入 `seed` 会产生确定性的微调变体。 |
| `describe(prompt, seed?)` | 本地确定性中英文语义解析器，把形容词与材质词直接转成 `SfxPatch`，零 AI 费用。 |
| `mutate(patch, amount?, seed?)` | 按幅度（`0..1`，默认 `0.15`）返回新的突变副本，不改动原对象。 |
| `sfx.setVolume(v)`／`sfx.setMuted(on)` | 调整总音量与静音状态，可通过 `sfx.volume` 和 `sfx.muted` 读取。 |
| `sfx.activeVoices` | 返回当前正在发声的声部数量（不超过 `maxVoices`）。 |
| `sfx.destroy()` | 停止所有声部并释放节点；仅关闭组件自行创建的 `AudioContext`，外部传入的保持开启。 |
| `PRESET_NAMES` | 全部 32 个内置预设名称的只读数组。 |

## 本地试听页

在本地启动静态服务器后，用浏览器打开 `components/sfx-synth/demo/audition.html`，即可点播全部 32 组预设、测试连播 `vary`、输入中英文描述实时合成音效，并验证与 `official/adaptive-music` 共用 `AudioContext`。
