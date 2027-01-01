# Hearthroom official components

This repository contains the shared game-card contracts and the stable official core catalog:

- `official/game-core` — rules engine, deterministic replay, and save core
- `official/engine-phaser` — Phaser 2D engine adapter
- `official/engine-three` — Three.js 3D engine adapter
- `official/engine-godot` — Godot engine adapter
- `official/multi-context-table` — isolated multi-AI memory table

All other reusable components (UI kits, input helpers, judges, narrators, templates, audio/FX) live and iterate in the [community source (`hearthroom/components-community`)](https://github.com/hearthroom/components-community). The 5 core components also have matching entries on the same SemVer line in `components-community`; day-to-day iteration happens there, and stable releases are manually promoted here via `node scripts/promote-from-community.mjs <name>@<version>`.

The source code and unit tests for the five core components are kept in the matching release tags of [`hearthroom/components-community`](https://github.com/hearthroom/components-community). This repository contains their published files, documentation and catalog media.

## Stage as canvas, features in components

The play stage and sandbox host act only as a canvas exposing foundational SDK capabilities; they must not render game-specific UI or change shared stage behaviour that affects other cards. Gameplay UI and higher-level wrappers (for example, an in-game model picker) belong in reusable components built on top of the stage's existing capabilities, leaving each card to decide how and where to mount them. If a component needs a foundational capability the stage does not yet expose, request that base capability rather than building UI into the stage.

See [AGENTS.md](AGENTS.md) for AI coding assistant guidance and [CONTRIBUTING.md](CONTRIBUTING.md) for the promotion and review process.

Pin the repository commit when consuming a contract.

| Card or source file | Contract |
| --- | --- |
| Source root · hearthroom-source.json | [JSON Schema](contracts/schemas/hearthroom-source.schema.json) |
| Source root · hearthroom-index.json | [JSON Schema](contracts/schemas/hearthroom-index.schema.json) |
| Component directory · component.json | [JSON Schema](contracts/schemas/component.schema.json) |
| Card root · hearthroom.lock.json | [JSON Schema](contracts/schemas/hearthroom.lock.schema.json) |
| Card assets · assets/manifest.json | [JSON Schema](contracts/schemas/assets-manifest.schema.json) |
| Card root · optional game and hosting fields | [JSON Schema](contracts/schemas/card.schema.json) |
| Game tag catalog | [Steam Store tag snapshot](contracts/game-tags.json) |

The schemas use Draft 7. Register [the shared definitions](contracts/schemas/shared.schema.json) alongside the individual schemas before compiling. Use the [manifest types](contracts/manifests.d.ts) for TypeScript consumers and the [game and adapter interfaces](contracts/game.d.ts) for runtime integration.

## File and hosting rules

- File paths in the manifests are relative to their respective source directories. Keep the original path text in the manifest. Encode each path segment when constructing a URL.
- A local asset manifest can omit an entry's URL. Push writes each entry's URL into the bootstrap manifest. Library URLs are absolute HTTPS URLs. GitHub relay URLs start with /gh/ and resolve at runtime against the card sandbox origin.
- Card hosting retains the author's repo, ref and root. For GitHub hosting, the pushed lock also includes hosting.github.commit as a full lowercase commit hash, including when the card declares zero components. This pin is optional in a local lock before the first push.
- After schema validation, consumers check invariants that depend on multiple fields or remote content. Verify SPDX identifiers, dependency ranges, unique file paths, lock directory and source identity, actual file sizes and hashes, and that deployed manifest URLs match their entry hashes and sizes. Check image sizes and the component's combined and critical-path size limits against the real files.
- A card's listed components represent author declarations. The public catalog can match declared source, component ID, version, commit and manifest hash to an approved version.

## Source index and promotion images

- Generate hearthroom-index.json from the source manifest and component files. Each row carries the component ID, version, kind, engine, localized title and summary, rating, effective license and source-relative directory. Resolve inherited licenses before writing the row. Check that each row matches its manifest, that IDs are unique and use the source name, and that the encoded index is at most 512 KiB.
- Use personalSourceName for sources added by a user. Official and community names belong to the two GitHub repositories configured by the platform. Validate repository identity before accepting either name. The gh name is reserved for routing. Match personal repositories by their canonical GitHub identity. Names are unique within each account's subscriptions.
- Apply catalog rules after checking the trusted repository identity. The official source uses MIT. The community source accepts MIT, Apache-2.0, BSD-2-Clause and BSD-3-Clause. Each source sets its submission rules. On the site, apply the viewer's adult-content setting to each component's rating. Render index names and summaries as plain text.
- An optional game.promoImages contains one to eight ordered PNG, JPEG or WebP paths relative to the card folder. Card push uploads them to the author's media library even for GitHub-hosted cards. The Provider validates image ownership, actual format and the 2 MiB limit before saving.

## Catalog reads and dependency resolution

- For other sources, authenticated users may preview the source page and component details before subscribing. Count distinct repositories across both page types against the same preview quota. Check the repository's block status on each read. Require an active subscription before showing install commands or installing from the source. Hide images in other sources' README previews and source pages when adult content is off. Official and community README images follow the site's ordinary image rules.
- Resolve every dependency of an official or community component through a matching version currently listed in the platform catalog. This applies at every level of the dependency chain.
- For a personal source, automatically resolve dependencies in the same repository or through the platform catalog. If a dependency points to another personal repository, require the author to add it explicitly by repository identity and version. A source name alone cannot select that repository. On update, stop if the source name now refers to a different repository than the lock records.
- Pin the catalog list to the commit it was read from and read the detail manifest at that same commit. If the commit is unavailable, refresh the list and detail together. Check the source identity, ID, directory, version, rating and effective license against the index row, then apply the detail view's rating rules before displaying it.
- At install time, resolve the requested version tag and independently verify the tagged commit's source and component identity, rating, effective license, block status and file hashes. Stop if the tag is missing or the checks fail. The version tag may resolve to a different commit from the catalog snapshot.

## Game tags

- A card with `game` declares one to twenty distinct Steam Store tag IDs in `game.tags`, in author order. The CLI and Provider reject IDs absent from the pinned `contracts/game-tags.json` during card validation. The website uses the same snapshot for search, selection, voting and filtering. Filter out entries marked `adult` when adult content is off, including when accepting tag selections and votes.
- Read the default picker options from the start of the Steam popularity order up to `defaultPopularLimit`. Search the full eligible catalog. Each row has `id`, the five Steam names in `names`, and the Hearthroom adult-content flag `adult`. `retrievedAt` records the date the snapshot was fetched.
- The source is Steam's public `https://store.steampowered.com/tagdata/populartags/<language>` endpoint. Join by `tagid` in `english` order, using `tchinese` for `zh-Hant`, `schinese` for `zh-Hans`, `japanese` for `ja`, and `koreana` for `ko`. Retain previously imported IDs if Steam drops them so existing selections and votes still resolve. Valve retired NSFW before this snapshot. Hearthroom flags the current Sexual Content, Nudity and Hentai IDs under its adult-content setting. See the [Steam Store tag update](https://steamcommunity.com/games/593110/announcements/detail/673994309884707519).

## GitHub relay

Build the path as /gh/{owner}/{repo}/{commit}/{encodedPath}?h={sha256}&n={bytes}&s={signature}.
The owner, repository, commit and SHA-256 are lowercase. Normalize the path before signing. Encode each path segment as UTF-8 using RFC 3986, with uppercase hex and literal slashes between segments. Decode and validate it exactly once when reading the request. Write the byte count as unsigned base 10 without leading zeros.

Sign the UTF-8 bytes of {owner}/{repo}/{commit}/{encodedPath}?h={sha256}&n={bytes} with HMAC-SHA256. The signature uses unpadded base64url. The optional &relay=1 stays outside the signature and asks the Worker to proxy the fetch. See the [shared signature fixture](contracts/relay-signature-vector.json).

Worker errors use an { "error": { "code": "...", "retryAfter": 30 } } body and the X-HR-Relay-Error header. The retryAfter field is optional and measured in seconds. The [status table](contracts/relay-errors.json) maps each code to its HTTP status.

## Verification

Run `npm ci` and `npm test`. CI compiles the TypeScript interfaces, checks manifest cases and verifies the shared relay fixture. `npm run check:dist` verifies each core component's published files and catalog media byte for byte against its community release tag, and checks that `hearthroom-index.json` matches the manifests; the official repository does not rebuild bundles or run community unit tests.

See [Contributing](CONTRIBUTING.md) for the review and submission process.
