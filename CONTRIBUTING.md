# Contributing to the official source

The official source holds only the 5 stable core components: `game-core`, `engine-phaser`, `engine-three`, `engine-godot`, and `multi-context-table`. All other components belong in [`hearthroom/components-community`](https://github.com/hearthroom/components-community).

Day-to-day development of the 5 core components also happens in `hearthroom/components-community` on the same SemVer version line. Once a core component release tag is verified there, maintainers manually promote that exact tag into this repository with:

```bash
node scripts/promote-from-community.mjs <name>@<version>
```

The promotion script copies the tag's published files (`files`, `dist/` including licence files), root-level Markdown docs and catalog media; rewrites `id`, core dependency prefixes (`community/*` → `official/*`) and core component references in the docs; keeps the official integration test byte for byte; and updates `hearthroom-index.json`. Source, templates, build inputs and unit tests stay in `components-community`. CI compares the official published files and media byte for byte with the community release tag commit rather than rebuilding them.

## Requirements

- **License.** The component is MIT. Every bundled file that is not your own work (an engine build, a font, an image, a sound) names its license in the `license` of its `files` entry and is credited in `NOTICE`.
- **Package.** A folder under `components/` with `component.json`, `README.md`, the agent guide named in `agentGuide`, and the catalog cover and up to four screenshots (PNG, JPEG or WebP, 512 KiB each). The entry file stays within the 2 MiB startup budget; a component's files stay within 20 MiB.
- **Dependencies.** Every dependency, at every level, is a version already listed in the official or community catalog.
- **Self-contained.** The component connects to no host and loads no remote code. Engine telemetry, update checks and CDN addresses are turned off or pointed at the card's own assets.
- **Rating.** `rating` matches what the component shows and ships.

## Review

CI builds the Hearthroom CLI and runs `hearthroom component pack --check --catalog --target official`: manifest format, license, file sizes and SHA-256 digests, the source index, catalog dependencies, image formats, the agent guide, and that released versions keep their content. It also verifies every published file and catalog image byte for byte against the matching community release tag (`scripts/verify-promoted.mjs`), and runs the repository's own tests, installation checks and example cards. It does not rebuild bundles or run community unit tests in the official repository.

### Checking locally

Run the same checks as CI before you push or open a pull request (`npm test`, `npm run check:dist` and `npm run smoke:card` expect a sibling `../components-community` checkout, or `HEARTHROOM_COMMUNITY_COMPONENTS_DIR` pointing at it; fetch its tags with `git -C ../components-community fetch --tags`):

```bash
npm ci
npm test
npm run check:dist
npm run replay:browser
npm run smoke:card
git fetch origin
hearthroom component pack --check --target official --base "$(git rev-parse origin/main)"
```

`--base` takes the full commit your change goes onto: `origin/main` for a push to main, the target branch for a pull request. Without it the check cannot see which versions are already released, so a changed file under an existing version passes locally and fails in CI.

The team then reviews the code: design, compatibility with the game core and existing cards, tests and documentation. An engine adapter also passes the cross-renderer check, where one game definition, one command log and one set of recorded model replies give the same final state hash in Node, Phaser and Three.js.

## Submitting

For new components or feature iterations, submit a pull request to [`hearthroom/components-community`](https://github.com/hearthroom/components-community) (see its `AGENTS.md` and `CONTRIBUTING.md`).

For promoting a verified core release from `components-community` into this repository:

1. Run `node scripts/promote-from-community.mjs <name>@<version>` and verify `npm test`, `npm run check:dist`, and `hearthroom component pack --check --catalog --target official --base "$(git rev-parse origin/main)"`.
2. Open a pull request with the `Promoted-From:` trailer emitted by the script.
3. After the pull request is merged, an upstream maintainer tags the release commit `<name>@<version>`.

## New versions

Each new version is its own pull request and goes through the same checks. Use a new semantic version whenever released files change; a version number already published cannot be reused for different content. When the saved data format changes, bump `saveVersion` and include a migration.

## Withdrawn versions

A version with a problem is withdrawn from the catalog. Cards that already include its files keep them; the team contacts the authors of affected cards.

## READMEs

The catalog shows `README.md` from the repository root and from each component folder, read at the same commit as the index. `README.zh-Hant.md`, `README.zh-Hans.md`, `README.en.md`, `README.ja.md` and `README.ko.md` are shown in that language. Each file can be up to 64 KiB. Markdown only: embedded HTML is shown as text, and relative links and images point to this repository at that commit.
