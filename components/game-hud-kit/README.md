# Game header and components drawer

This component (`official/game-hud-kit`) gives a full-stage game card its own top bar: a back button, the game title, optional controls and sound buttons, and a **Components** button that opens a drawer listing the official components the card is built with. Each row has a one-tap install command and a link to the component's page, so a player who is also an author can reuse what they just played. It also provides a slot for the turn status line, a one-line tip over the play field and a short phase banner.

All built-in labels come in Traditional Chinese, Simplified Chinese, English, Japanese and Korean, and colors follow the chat page theme in both light and dark mode.

**When to use it**: full-stage game cards, especially demos and templates whose components are worth showing to other authors. Skip it if your card already draws its own header, or if it runs inside the chat without a full stage.

## Install

```sh
hearthroom component add official/game-hud-kit --dir my-game
hearthroom media manifest my-game
```

It requires `official/game-barrier` (its back button is the barrier's close button). After running the second command, give `dist/index.mjs` a short key (such as `game-hud-kit`) in your asset manifest.

## Minimal example

```js
const { createGameHud } = await import(url('game-hud-kit'));

const hud = createGameHud({
  container: root,          // the card's root inside the stage
  barrier,                  // from official/game-barrier
  sdk,
  field: playArea,          // tips and banners sit over this element
  title: 'Starport Arena',
  components: [
    { id: 'official/virtual-input', name: 'Virtual input', role: 'Drives the joystick, dash button and key bindings.' },
    { id: 'official/game-core', name: 'Game core', role: 'Records inputs for the end-of-run replay.' },
  ],
  settingsAction: { onClick: () => input.openSettings() },
  audio: { muted: false, onToggle: (muted) => adapter.setMuted(muted) },
});

hud.showTip('Use WASD to steer into the glowing core', { autoHideMs: 0 });
// On the player's first move:
hud.playerActed();
// Pause your loop while the drawer is open:
if (hud.drawerOpen) return;
```

## API

### `createGameHud(options)`

Inserts the header and the status slot at the top of `container` and returns the control object. Throws `TypeError` if `container` is missing.

| Parameter | Required | Default | Description |
|---|---|---|---|
| `container` | Yes | — | The card's root element; the header and `statusSlot` go at its top, the drawer covers it |
| `title` | Yes | — | Game title shown in the header |
| `components` | Yes | — | `[{ id, name, role, installCmd? }]`: catalog id, a name and one sentence about its job in this card, in the player's language |
| `barrier` | No | — | The `official/game-barrier` controller; its close button becomes the header's back button |
| `field` | No | `container` | The play area element; tips and banners are positioned over it |
| `settingsAction` | No | — | `{ onClick, label? }`: shows the ⚙ button, usually opening the controls settings |
| `audio` | No | — | `{ muted, onToggle(muted) }`: shows the sound button |
| `drawerToggle` | No | — | `{ label, checked, onChange(on) }`: one switch at the top of the drawer |
| `sdk`, `locale`, `copy` | No | auto-detected | Locale source, locale override, or overrides for any string in `HUD_TEXT` |
| `hostname` | No | `location.hostname` | Site used to build component and guide links |

### Returned object and other exports

| Member | Description |
|---|---|
| `statusSlot` | Empty element under the header for a turn status line (`official/game-turn-ux`) |
| `setTitle(text)`, `setPhase(text)` | Change the title, or show a short phase after it |
| `setMuted(on)` | Update the sound button without calling `onToggle` |
| `showTip(text, { autoHideMs?, inline?, host? })` | One tip over the field (5 s by default, `0` keeps it); `inline` puts it at the top of `host` instead |
| `hideTip()`, `playerActed()` | Hide the tip; `playerActed` hides it unless shown with `dismissOnAction: false` |
| `showBanner(text, subtitle?, ms?)` | A centred phase banner for `ms` (1200 by default); a still fade with reduced motion |
| `openComponentsDrawer()`, `closeComponentsDrawer()`, `drawerOpen` | Drive the drawer, or check whether it covers the game |
| `destroy()` | Remove every node and listener it added |
| `siteOf`, `componentUrl`, `guideUrl`, `drawerItems`, `installCommand`, `copyText`, `HUD_TEXT`, `hudLocale` | Link builders and helpers used by the drawer |

## FAQ

**Why is there no model, credits or record button in this header?**
The host's control row above the card already shows them. Repeating them would give the player two places that disagree.

**Where do the component links point?**
To the component's page on the same site the card is playing on, in the player's language. On a local preview they point to the public site.

**What happens when the clipboard is blocked?**
The row shows the install command in a read-only field, already selected, so the player can copy it by hand.

**Does Esc reach my game while the drawer is open?**
No. The drawer closes on Esc and stops the key there, so an Esc binding in your input layer does not fire at the same moment.
