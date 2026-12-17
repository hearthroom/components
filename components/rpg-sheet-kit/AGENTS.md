# RPG inventory, relations and quest sheet

Use `official/rpg-sheet-kit` when a text-adventure, TRPG, or hybrid card needs a deterministic item bag (stacking, consumables, equipment slots and stat bonuses, click-to-draft into `sdk.input`), multi-axis character relationship meters (exact, non-spoiler `band`, or quantized `fuzzy` ranges, plus `crossing-meter` faction bars), and a quest ledger with step checklists, countdown ticks, and a `day-track` timeline. Pure data core has zero DOM or third-party dependencies and makes zero AI calls.

## Minimal working example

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
      { id: 'coat', name: '長大衣', qty: 1, category: '裝備', slot: 'armor', modifiers: { def: 2, sanMax: 5 } },
    ],
  },
  relations: {
    axes: [
      { id: 'trust', label: '信任', min: 0, max: 100, display: 'band',
        bands: [{ min: 0, max: 39, label: '戒備', tone: 'danger' }, { min: 40, max: 69, label: '觀望', tone: 'mid' }, { min: 70, max: 100, label: '交心', tone: 'high' }] },
      { id: 'favor', label: '揣測好感', min: 0, max: 100, display: 'fuzzy', fuzzRadius: 10 },
    ],
    characters: [
      { id: 'boss', name: '林掌櫃', role: '古董店老闆', values: { trust: 58, favor: 63 } },
    ],
    meters: [
      { id: 'tension', title: '局勢張力', segments: [{ label: '安全', value: 45, tone: 'positive' }, { label: '疑雲', value: 35, tone: 'warn' }, { label: '異變', value: 20, tone: 'danger' }] },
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
        steps: [{ id: 's1', label: '取得銅鑰匙', status: 'past' }, { id: 's2', label: '打開地下室門鎖', status: 'now' }],
        countdown: { remaining: 3, total: 5, unit: '回合', onExpire: 'fail' },
      },
    ],
  },
}, { locale: sdk?.user?.get?.()?.locale });

const panel = createRpgSheetPanel({
  container: sheetHost,
  sheet,
  sdk,
  slotLabels: { armor: '防具', weapon: '武器' },
});
```

## Key rules and recipes

- **Tapping an item or quest only fills `sdk.input` (never auto-sends)**: `createRpgSheetPanel` calls `fillInputDraft(sdk, draft)` which uses `sdk.input.set` + `sdk.input.focus` and gracefully handles IME composition (`INVALID_ARGS`) or missing `sdk.input`. Do not call `sdk.message.send()` inside an item tap unless the player taps an explicit send control.
- **Spoiler-safe relationships (`band` / `fuzzy`)**:
  - `display: 'band'` renders discrete stage steps and `bandLabel` only; exact numbers never enter the DOM or `getPublicSummary()`.
  - `display: 'fuzzy'` quantizes exact values into coarse buckets (e.g. 62 and 67 yield the same `Around 55–75` range) so players cannot reverse-engineer exact scores.
  - Game logic reads exact numbers with `sheet.relations.getExactValue(charId, axisId)`.
- **Save / rewind / `chat-state-sync` integration**:
  - Persist `sheet.getSnapshot()` (plain JSON with `schemaVersion: 1`, safe for `sdk.save` 64 KiB budget) on `sheet.onChange(...)`.
  - Restore on rewind or reload with `sheet.loadSnapshot(saved)` — the panel re-renders automatically.
  - Pass `sheet.getPublicSummary()` (never `getSnapshot()`) when summarizing state for the main conversation prompt so hidden `band`/`fuzzy` values stay protected.
- **Headless usage (no DOM)**: import `createInventory`, `createRelations`, `createQuestLedger`, `createRpgSheet`, `normalizeSegments`, or `fillInputDraft` directly in Node or rule engines.
- **Theming**: set `--hr-sheet-bg`, `--hr-sheet-surface`, `--hr-sheet-fg`, `--hr-sheet-muted`, `--hr-sheet-border`, `--hr-sheet-accent`, `--hr-sheet-positive`, `--hr-sheet-warn`, `--hr-sheet-danger`, `--hr-sheet-font`, or `--hr-sheet-radius` on any ancestor. Unset variables follow the host `--chat-*` light/dark theme automatically inside `@layer hr-comp`.
- **Cleanup**: call `panel.destroy()` when unmounting or switching conversations.
- **Local preview**: run `hearthroom game preview <card-dir>` to render the card locally with a synthetic SDK (zero credits), capture phone (`390x844`) and desktop (`1440x900`) screenshots, and report console errors (add `--theme both` for dark and light shots or `--serve` for an interactive URL).
