# Contributing to the official source

The official source holds the components the Hearthroom team maintains: the game core, the engine adapters and the components built on them. A component merged here is listed in the catalog on the Games page under the official source.

## Requirements

- **License.** The component is MIT. Every bundled file that is not your own work (an engine build, a font, an image, a sound) names its license in the `license` of its `files` entry and is credited in `NOTICE`.
- **Package.** A folder under `components/` with `component.json`, `README.md`, the agent guide named in `agentGuide`, and the catalog cover and up to four screenshots (PNG, JPEG or WebP, 512 KiB each). The entry file stays within the 2 MiB startup budget; a component's files stay within 20 MiB.
- **Dependencies.** Every dependency, at every level, is a version already listed in the official or community catalog.
- **Self-contained.** The component connects to no host and loads no remote code. Engine telemetry, update checks and CDN addresses are turned off or pointed at the card's own assets.
- **Rating.** `rating` matches what the component shows and ships.

## Review

CI builds the Hearthroom CLI and runs `hearthroom component pack --check --catalog --target official`: manifest format, license, file sizes and SHA-256 digests, the source index, catalog dependencies, image formats, the agent guide, and that released versions keep their content. The repository's own tests run as well.

### Checking locally

Run the same checks as CI before you push or open a pull request:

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

1. Fork this repository, add your folder under `components/` and list it in `hearthroom-source.json`.
2. From the repository root, run `hearthroom component submit --to official components/<name>`. It checks the package and its catalog dependencies, then updates `component.json` and `hearthroom-index.json`; commit both with your files.
3. Open a pull request and fill in the template: build steps, licenses and credits for bundled files, the reason for the rating, and the tests you ran.

After the pull request is merged and the version is approved for release, an upstream maintainer tags the release commit `<name>@<version>`.

## New versions

Each new version is its own pull request and goes through the same checks. Use a new semantic version whenever released files change; a version number already published cannot be reused for different content. When the saved data format changes, bump `saveVersion` and include a migration.

## Withdrawn versions

A version with a problem is withdrawn from the catalog. Cards that already include its files keep them; the team contacts the authors of affected cards.

## READMEs

The catalog shows `README.md` from the repository root and from each component folder, read at the same commit as the index. `README.zh-Hant.md`, `README.zh-Hans.md`, `README.en.md`, `README.ja.md` and `README.ko.md` are shown in that language. Each file can be up to 64 KiB. Markdown only: embedded HTML is shown as text, and relative links and images point to this repository at that commit.
