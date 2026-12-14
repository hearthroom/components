# Contribute to the official source

Use MIT for the component and each bundled file. Review covers design, compatibility, tests and documentation. Engine adapters also need the engine smoke checks.

1. Fork this repository and add the component directory under `components/`. List the directory in `hearthroom-source.json`.
2. Add `component.json`, `README.md`, the agent guide and the catalog images. Keep the component ID stable, use a new semantic version for changed files, and list any dependencies that are already available in the platform catalog.
3. Run `hearthroom component submit --to official components/<name>`. Commit the updated `component.json` and root `hearthroom-index.json` with the package files.
4. Open a pull request from your fork. Include the build steps, license and attribution for bundled files, evidence for your declared rating and any renderer tests. Tag the released Git commit as `<name>@<version>`.

The catalog reads `README.md` from the source root and each component directory at the same commit as the index. Add `README.zh-Hant.md`, `README.zh-Hans.md`, `README.en.md`, `README.ja.md` or `README.ko.md` for localized text. Keep each file within 64 KiB.
