# Godot 4 Web Adapter (`official/engine-godot`)

Run single-threaded Godot 4.3+ GDScript Web exports inside Hearthroom's sandbox stage and connect them to `official/game-core` for AI turns, deterministic state commands, and saves.

> Note: Five-language localized READMEs (`README.zh-Hant.md`, `README.zh-Hans.md`, `README.ja.md`, `README.ko.md`, and polished `README.md`) are owned by the copy team before release tagging.

## What is included

- `dist/index.mjs`: `createGodotAdapter`, `createGodotBridge`, `createGodotUrlRouter`, `computeCanvasMetrics`
- `dist/templates/starter.mjs`: Starter launcher pairing `starterGameDef` with `createGodotAdapter`
- `addons/hearthroom/`: Godot 4 GDScript Autoload plugin (`HearthroomBridge`)
- `templates/starter/godot/`: Minimal single-threaded Godot 4.3+ GDScript project (`project.godot`, `export_presets.cfg`, `main.tscn`, `main.gd`)

## Quick start

1. Copy `addons/hearthroom/` into your Godot 4.3+ project and enable the **Hearthroom Bridge** plugin (registers Autoload `Hearthroom`).
2. Export for Web with **Thread Support disabled** (single-threaded) and **Compatibility** renderer.
3. Place the exported `game.js`, `game.wasm`, `game.pck` (and optional `game.audio.worklet.js`) under your card's `assets/godot/` folder. Both `library` and `github` hosting support `.wasm` and `.pck` up to 100 MiB per file (`github` hosting is recommended for large `.wasm`/`.pck` files).
4. Mount `createGodotAdapter` in your card launch script and call `Hearthroom.dispatch(...)`, `Hearthroom.run_turn(...)`, and `Hearthroom.checkpoint(...)` from GDScript.

## Constraints

- **GDScript only** (C# Web export is not supported by Godot).
- **Single-threaded export only** (sandbox runs without COOP/COEP).
- **Safari / iOS guidance**: use Compatibility Renderer, enable ETC2/ASTC VRAM compression, and use `PLAYBACK_TYPE_STREAM` for long music tracks.
