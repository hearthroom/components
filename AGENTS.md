# Hearthroom Official Components (Agent Guide)

Read this file when working on `hearthroom/components` contracts or the five stable core components (`official/game-core`, `official/engine-phaser`, `official/engine-three`, `official/engine-godot`, `official/multi-context-table`).

## 1. Scope and Where Changes Go

- **New components and day-to-day iteration** belong in [`hearthroom/components-community`](https://github.com/hearthroom/components-community) (follow its `AGENTS.md` and `CONTRIBUTING.md`).
- **Official source (`official`)** holds only the five stable core components plus shared schemas and contracts under `contracts/`.
- **Manual promotion**: Verified core releases in `components-community` are promoted on the same SemVer line via:
  ```bash
  node scripts/promote-from-community.mjs <name>@<version>
  ```
  Source, unit tests and build inputs stay in `components-community`. The official component receives the tag's published files, `dist/`, catalog docs and media; `scripts/verify-promoted.mjs` (run by `npm run check:dist`) compares those files byte for byte with the community release tag instead of rebuilding them. Never fork core versions between `community` and `official`, and never modify files under an already-tagged version.

## 2. Layering Boundary: Stage as Canvas

- The play stage and sandbox host are a **canvas** that exposes foundational SDK capabilities only—never render game-specific UI in the stage or alter shared stage behaviour that affects other cards.
- Build gameplay UI and higher-level wrappers (such as an in-game model picker) inside **components** on top of existing SDK capabilities, letting each card decide placement and styling.
- When a component needs a foundational capability the stage does not yet provide, request that base capability instead of adding UI or card-specific behaviour to the stage.

## 3. Hard Rules and Local Checks

- **License**: MIT for all official core components; credit every bundled third-party file in `component.json` (`files[].license`) and root `NOTICE`.
- **Self-contained & anti-theft**: No external network calls or remote code loads in component bundles; never include private card prompts, Lorebooks, rules, or unlicensed media.
- **Keep `contracts/recipes.json` synced** with `hearthroom/cli` (`internal/gamecontract/recipes.json`).
- **Verify locally** (expects sibling `../components-community` or `HEARTHROOM_COMMUNITY_COMPONENTS_DIR`):
  ```bash
  npm test
  npm run check:dist   # compares official published files and media with the community release tags
  npm run replay:browser
  npm run smoke:card
  hearthroom component pack --check --catalog --target official --base "$(git rev-parse origin/main)"
  ```
