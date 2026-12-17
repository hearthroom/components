# RPG持ち物・関係・任務シート

`official/rpg-sheet-kit` は、テキスト冒険・TRPG・ハイブリッドゲームカード向けのキャラクター帳キットです。数量管理や装備補正つきの持ち物、正確な数値のほかにネタバレを防ぐ段階帯（`band`）と曖昧範囲（`fuzzy`）を選べる多軸の人物関係メーター、手順・期限カウントダウン・横型スケジュール軸を備えた任務帳をまとめて組み込めます。

持ち物や任務を押すと、編集できる行動文をチャット入力欄（`sdk.input`）へ入れてフォーカスします。自動で送信することはありません。データコアは DOM や外部ライブラリに依存せず、AI 呼び出しも行いません。5 言語とライト／ダークテーマに対応します。

**使いどころ**：持ち物や装備補正、人物の好感度、期限付き依頼を会話文だけで管理すると計算がずれやすいテキスト冒険や TRPG カードに向いています。

## インストール

```sh
hearthroom component add official/rpg-sheet-kit --dir my-card
hearthroom media manifest my-card
```

2 行目のあと、アセット一覧で `dist/index.mjs` に短いキー名（例：`rpg-sheet-kit`）を付けます。

## 最小例

```js
const { createRpgSheet, createRpgSheetPanel } = await import(url('rpg-sheet-kit'));

const sheet = createRpgSheet({
  stats: [
    { id: 'hp', label: '体力', value: 18, min: 0, max: 20, tone: 'positive' },
    { id: 'san', label: '正気度', value: 64, min: 0, max: 99, tone: 'warn' },
  ],
  inventory: {
    items: [
      { id: 'copper-key', name: '銅の鍵', qty: 1, category: '手がかり', actionDraft: '{name}で地下室の鍵穴を試す。' },
      { id: 'tonic', name: '鎮静薬', qty: 2, category: '消耗品', consumable: true, actionDraft: '{name}を飲む。' },
      { id: 'coat', name: '厚手のコート', qty: 1, category: '装備', slot: 'armor', modifiers: { def: 2 } },
    ],
  },
  relations: {
    axes: [
      {
        id: 'trust',
        label: '信頼',
        min: 0,
        max: 100,
        display: 'band',
        bands: [
          { min: 0, max: 39, label: '警戒', tone: 'danger' },
          { min: 40, max: 69, label: '様子見', tone: 'mid' },
          { min: 70, max: 100, label: '信頼', tone: 'high' },
        ],
      },
      { id: 'favor', label: '好意の気配', min: 0, max: 100, display: 'fuzzy', fuzzRadius: 10 },
    ],
    characters: [
      { id: 'lin', name: '林店主', role: '骨董店主', values: { trust: 58, favor: 63 } },
    ],
    meters: [
      {
        id: 'tension',
        title: '周囲の空気',
        segments: [
          { label: '平穏', value: 45, tone: 'positive' },
          { label: '噂', value: 35, tone: 'warn' },
          { label: '異変', value: 20, tone: 'danger' },
        ],
      },
    ],
  },
  quests: {
    timeline: {
      title: '雨夜の調査日程',
      currentIndex: 1,
      nodes: [{ label: '来店' }, { label: '調査' }, { label: '対峙' }, { label: '夜明け' }],
    },
    quests: [
      {
        id: 'cellar',
        title: '地下室を調べる',
        priority: 'main',
        steps: [
          { id: 's1', label: '銅の鍵を見つける', status: 'past' },
          { id: 's2', label: '地下室の扉を開ける', status: 'now' },
        ],
        countdown: { remaining: 3, total: 5, unit: 'ターン', onExpire: 'fail' },
      },
    ],
  },
}, { locale: sdk?.user?.get?.()?.locale });

const panel = createRpgSheetPanel({ container: sheetHost, sheet, sdk });
```

## API

### 純粋データコア（DOM 非依存）

| エクスポート | 説明 |
|---|---|
| `createRpgSheet(initial?, options?)` | `stats`・`inventory`・`relations`・`quests` を統合。`getSnapshot()`／`loadSnapshot(snap)`、`getPublicSummary()`、`setStat()`／`adjustStat()`、`onChange(fn)` を備えます。 |
| `createInventory(initial?, options?)` | 持ち物と装備の管理：`add`・`remove`・`consume`・`setQty`・`equip`・`unequip`・`isEquipped`・`getEquipped`・`getModifiers`・`formatActionDraft`・`get`・`list`・`count`・`totalQty`・`toJSON`／`fromJSON`・`onChange`。 |
| `createRelations(initial?, options?)` | 多軸の人物関係：`defineAxis`・`setCharacter`・`removeCharacter`・`setValue`・`adjust`（帯またぎ検知つき）・`getExactValue`・`getPublicView`・`listPublicViews`・`setMeters`／`getMeters`・`toJSON`／`toPublicJSON`／`fromJSON`・`onChange`。 |
| `createQuestLedger(initial?, options?)` | 任務と日程軸：`addQuest`・`updateQuest`・`removeQuest`・`advanceStep`・`setStepStatus`・`completeQuest`・`failQuest`・`tickCountdown`・`formatActionDraft`・`setTimeline`・`advanceTimeline`・`getTimeline`・`getQuest`・`listQuests`・`toJSON`／`fromJSON`・`onChange`。 |
| `normalizeSegments(segments)` | 複数区分の重みを合計 100% の比率に正規化します。 |
| `fillInputDraft(sdk, text, options?)` | `sdk.input` へ行動文を入れてフォーカスします（自動送信しません）。IME 変換中のエラーも安全に扱います。 |

### UI パネルと単体ウィジェット

| エクスポート | 説明 |
|---|---|
| `createRpgSheetPanel(options)` | 持ち物・関係・任務の 3 タブを備えたレスポンシブパネルを描画します。`{ root, render, setTab, getTab, setFeedback, destroy }` を返します。 |
| `renderCrossingMeter(doc, meter)` | 横型の比率バーを単体で描画します。 |
| `renderTimelineTrack(doc, timeline)` | `past`／`now`／`future` の横型タイムラインを単体で描画します。 |
| `SHEET_CSS_VARS`、`SHEET_TEXT`、`sheetLocale`、`formatCopy` | テーマ変数名と 5 言語テキスト補助。 |

## 見た目の調整

カードルートや親要素に `--hr-sheet-*` を指定すると配色を変更できます。未指定の変数は `--chat-*` のライト／ダークテーマに従います。

## よくある質問

**道具を押してもすぐ送信されないのはなぜですか？**
プレイヤーが台詞や細かい意図を書き足してから送れるようにするためです。入力欄へ下書きを入れてフォーカスするだけに留めています。

**`band` と `fuzzy` はどうやって内部数値を隠していますか？**
`band` は段階名とステップ数だけを DOM と `getPublicSummary()` に出します。`fuzzy` は同じ量子化バケット内の近接値をすべて同じ推定範囲と帯位置に丸めるため、画面から正確な整数を逆算できません。
