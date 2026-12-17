# RPG inventory, relations and quest sheet

`official/rpg-sheet-kit` gives text-adventure, TRPG, and hybrid cards a ready-to-use character sheet: an item bag with stacking, consumables, and equipment bonuses; multi-axis character relationship meters that support non-spoiler bands and fuzzy ranges; and a quest ledger with step checklists, countdowns, and a horizontal day-track timeline.

Tapping an item or quest fills an editable action draft into the player's chat input (`sdk.input`) without sending a message automatically. The pure-data core has zero DOM or third-party dependencies, makes zero AI calls, and follows the host chat theme in light and dark modes across five languages.

**When to use it:** Text-adventure, mystery, palace intrigue, or TRPG cards where tracking inventory, equipment bonuses, relationships, or timed objectives in plain chat bubbles becomes error-prone.

## Install

```sh
hearthroom component add official/rpg-sheet-kit --dir my-card
hearthroom media manifest my-card
```

After updating the manifest, give `dist/index.mjs` a short key (for example `rpg-sheet-kit`).

## Minimal example

```js
const { createRpgSheet, createRpgSheetPanel } = await import(url('rpg-sheet-kit'));

const sheet = createRpgSheet({
  stats: [
    { id: 'hp', label: 'HP', value: 18, min: 0, max: 20, tone: 'positive' },
    { id: 'san', label: 'Sanity', value: 64, min: 0, max: 99, tone: 'warn' },
  ],
  inventory: {
    items: [
      { id: 'copper-key', name: 'Copper Key', qty: 1, category: 'Key', actionDraft: 'I try the {name} on the cellar lock.' },
      { id: 'tonic', name: 'Calming Tonic', qty: 2, category: 'Consumable', consumable: true, actionDraft: 'I drink a {name}.' },
      { id: 'coat', name: 'Heavy Coat', qty: 1, category: 'Gear', slot: 'armor', modifiers: { def: 2 } },
    ],
  },
  relations: {
    axes: [
      {
        id: 'trust',
        label: 'Trust',
        min: 0,
        max: 100,
        display: 'band',
        bands: [
          { min: 0, max: 39, label: 'Wary', tone: 'danger' },
          { min: 40, max: 69, label: 'Cautious', tone: 'mid' },
          { min: 70, max: 100, label: 'Trusted', tone: 'high' },
        ],
      },
      { id: 'favor', label: 'Estimated Favor', min: 0, max: 100, display: 'fuzzy', fuzzRadius: 10 },
    ],
    characters: [
      { id: 'lin', name: 'Shopkeeper Lin', role: 'Antique dealer', values: { trust: 58, favor: 63 } },
    ],
    meters: [
      {
        id: 'tension',
        title: 'District Balance',
        segments: [
          { label: 'Calm', value: 45, tone: 'positive' },
          { label: 'Rumors', value: 35, tone: 'warn' },
          { label: 'Panic', value: 20, tone: 'danger' },
        ],
      },
    ],
  },
  quests: {
    timeline: {
      title: 'Investigation Schedule',
      currentIndex: 1,
      nodes: [{ label: 'Arrival' }, { label: 'Clues' }, { label: 'Confront' }, { label: 'Dawn' }],
    },
    quests: [
      {
        id: 'cellar',
        title: 'Inspect the cellar',
        priority: 'main',
        steps: [
          { id: 's1', label: 'Find the copper key', status: 'past' },
          { id: 's2', label: 'Unlock the cellar door', status: 'now' },
        ],
        countdown: { remaining: 3, total: 5, unit: 'turns', onExpire: 'fail' },
      },
    ],
  },
}, { locale: sdk?.user?.get?.()?.locale });

const panel = createRpgSheetPanel({ container: sheetHost, sheet, sdk });
```

## API

### Pure-data core (zero DOM dependencies)

| Export | Purpose |
|---|---|
| `createRpgSheet(initial?, options?)` | Unified store combining `stats`, `inventory`, `relations`, and `quests`. Exposes `getSnapshot()` / `loadSnapshot(snap)`, `getPublicSummary()`, `setStat()` / `adjustStat()`, and `onChange(fn)`. |
| `createInventory(initial?, options?)` | Item stacking, slot limits, `add`, `remove`, `consume`, `setQty`, `equip`, `unequip`, `isEquipped`, `getEquipped`, `getModifiers`, `formatActionDraft`, `get`, `list`, `count`, `totalQty`, `toJSON` / `fromJSON`, `onChange`. |
| `createRelations(initial?, options?)` | Multi-character multi-axis relations: `defineAxis`, `setCharacter`, `removeCharacter`, `setValue`, `adjust` (returns `crossedBand`), `getExactValue`, `getPublicView`, `listPublicViews`, `setMeters` / `getMeters`, `toJSON` / `toPublicJSON` / `fromJSON`, `onChange`. |
| `createQuestLedger(initial?, options?)` | Quest tracking and timelines: `addQuest`, `updateQuest`, `removeQuest`, `advanceStep`, `setStepStatus`, `completeQuest`, `failQuest`, `tickCountdown`, `formatActionDraft`, `setTimeline`, `advanceTimeline`, `getTimeline`, `getQuest`, `listQuests`, `toJSON` / `fromJSON`, `onChange`. |
| `normalizeSegments(segments)` | Normalizes weighted segments to percentages summing cleanly to 100% for multi-segment bars. |
| `fillInputDraft(sdk, text, options?)` | Inserts a draft into `sdk.input` (`set` / `append` / `insert`) and focuses it without calling `sdk.message.send()`. Catches IME composition (`INVALID_ARGS`) safely. |

### UI panel and standalone widgets

| Export | Purpose |
|---|---|
| `createRpgSheetPanel(options)` | Renders the tabbed sheet (Inventory, Relations, Quests), stats bar, filters, draft actions, and empty states. Returns `{ root, render, setTab, getTab, setFeedback, destroy }`. |
| `renderCrossingMeter(doc, meter)` | Renders a standalone multi-segment horizontal proportion bar. |
| `renderTimelineTrack(doc, timeline)` | Renders a standalone `past` / `now` / `future` horizontal schedule track. |
| `SHEET_CSS_VARS`, `SHEET_TEXT`, `sheetLocale`, `formatCopy` | Theme variable names and five-language text helpers. |

## Custom styling

Override any `--hr-sheet-*` variable on the card root or an ancestor. Unset variables follow `--chat-*` automatically in both light and dark themes.

```css
.my-sheet {
  --hr-sheet-bg: #121722;
  --hr-sheet-surface: #1b2232;
  --hr-sheet-fg: #f3f0e6;
  --hr-sheet-muted: #98a4bc;
  --hr-sheet-border: #2c3852;
  --hr-sheet-accent: #f0a848;
  --hr-sheet-positive: #34b37e;
  --hr-sheet-warn: #e5a03b;
  --hr-sheet-danger: #e5484d;
  --hr-sheet-radius: 10px;
}
```

## FAQ

**Why does tapping an item only fill the input box instead of sending immediately?**
Players often want to add context or edit their phrasing before spending a turn. Filling `sdk.input` and focusing it gives immediate convenience without surprising sends.

**How do `band` and `fuzzy` modes prevent players from peeking at exact numbers?**
In `band` mode, only the stage label and step count enter the DOM and `getPublicSummary()`. In `fuzzy` mode, nearby scores inside the same bucket map to the exact same range and bar position, so inspecting the page cannot reveal the hidden integer.

**How do I save and restore state on rewind?**
Store `sheet.getSnapshot()` in `sdk.save` (or your state-sync layer) inside `sheet.onChange()`, and restore it with `sheet.loadSnapshot(saved)`. Use `sheet.getPublicSummary()` when injecting a state summary into chat prompts.
