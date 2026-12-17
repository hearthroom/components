# チャット判定・ダイスロールカード

`official/chat-check-roll` は、テキスト冒険や TRPG カードに確定的なスキル判定（`d20`・`d100` CoC・`2d6` PbtA・対抗／カスタム表）を追加します。プログラムが情報ファイアウォールの内側で真の成否を計算し、ダイス演出後に確定した結果だけを AI へ渡すことで手加減を防ぎます。

## AI エージェントへの頼み方

- 「`official/chat-check-roll` をこの探索カードに組み込んで、鍵開けや正気度チェックを非公開目標値の d100 ダイスで判定し、確定した結果だけをチャットに送ってください。」
- 「`official/chat-check-roll` を `official/sfx-synth` と `official/game-juice` につないで、クリティカル時は金フラッシュ、ファンブル時は画面揺れを出してください。」

## 使う場面／使わない場面

- **使う場面**：チャット冒険や TRPG カードでダイス演出付き判定（`d20`・`d100`・`2d6`・対抗表）、有利／不利、非公開目標値ファイアウォールが必要なとき。
- **使わない場面**：UI なしの純粋な抽選・天井・山札・ダイス式だけが必要な場合は、`official/game-rng-kit` を直接使ってください。

## インストールと最小例

```sh
hearthroom component add official/chat-check-roll --dir my-card
hearthroom media manifest my-card
```

```js
const { createCheckRoller } = await import(url('chat-check-roll'));

const roller = createCheckRoller({
  seed: 'antiques-night-1',
  sdk,
  sfx,   // 任意：official/sfx-synth
  juice, // 任意：official/game-juice
});

roller.mount(container, {
  label: '鍵開け',
  system: 'd20',
  stat: 3,
  statLabel: '敏捷',
  modifiers: [{ label: '錆びたピック', value: -1 }],
  dc: 14,
  firewall: true,
  triggers: {
    success: { effect: '鍵が静かに開いた' },
    failure: { effect: '罠は作動しなかった' },
    critFailure: { effect: '毒針の罠が作動した', stateDelta: { hp: -4 } },
  },
}, {
  onRoll: ({ internal }) => applyLocalState(internal.stateDelta),
});
```

## 対応ルールと API 概要

| ルール | 主な機能 |
|---|---|
| `d20` | 1d20、有利（`2d20kh1`）、不利（`2d20kl1`）、出目 20／1 のクリティカル・ファンブル、任意の `partialMargin`。 |
| `d100` | CoC 7 版の下方判定、通常／ハード／イクストリーム目標値、ボーナス／ペナルティダイス（`0..3`）、技能 `<50` は 96–100、それ以上は 100 でファンブル。 |
| `2d6` | PbtA 帯域（`6-`／`7–9`／`10+`）、有利（`3d6kh2`）、不利（`3d6kl2`）、任意の `12+`／`2` 極端判定。 |
| `opposed` | 非公開の相手との対抗ロール（`opponentExpr`＋`opponentStat`）、またはカスタム結果表（`table`）。 |

- `resolveCheck(spec, { rng?, seed?, locale?, copy? })` — 純粋関数の判定エンジン。`{ publicResult, promptText, internal }` を返します。
- `formatCheckPrompt(resolution, { locale?, copy?, marginMode? })` — 5 言語の判定結果文を生成します（`'exact' | 'band' | 'none'`）。
- `mountCheckCard(options)` — `--chat-*` ライト／ダーク両対応と `prefers-reduced-motion` に準拠したダイスカードを描画し、クリック同期で `sdk.message.send` を呼び出します。
- `createCheckRoller(options)` — 単一の決定論的 RNG、公開判定履歴、マウント済みカードをまとめて管理します。

## ファイアウォールとプライバシー境界

- 既定で `firewall: true` が有効になり、非公開の `dc`・`threshold`・`opponentStat`・カスタム `table`・未発動の `triggers` は `internal` のみに留まり、`publicResult`・リプレイ状態・`promptText` へは一切出力されません。
- カードの非公開設定やロアブックは読み取らず、自前で AI 呼び出しも行いません。
