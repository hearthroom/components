## Component and version

- ID and version
- Catalog rating and preview images
- License and attribution for the component and bundled files
- Build and test commands
- Published dependency versions

## Checks

- [ ] I have permission to publish every included file and image.
- [ ] The package uses its declared assets and contains no external requests or remote code loads.
- [ ] Core promotion ran `node scripts/promote-from-community.mjs <name>@<version>`, preserved the `Promoted-From:` trailer, and passed `npm test`, `npm run check:dist`, and `hearthroom component pack --check --catalog --target official --base "$(git rev-parse origin/main)"`.
- [ ] I used a new version for changed released content.
