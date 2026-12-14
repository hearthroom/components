# Hearthroom official components

This repository contains the shared game-card contracts and the source catalog for official components. Pin the repository commit when consuming a contract.

| Card or source file | Contract |
| --- | --- |
| Source root · hearthroom-source.json | [JSON Schema](contracts/schemas/hearthroom-source.schema.json) |
| Component directory · component.json | [JSON Schema](contracts/schemas/component.schema.json) |
| Card root · hearthroom.lock.json | [JSON Schema](contracts/schemas/hearthroom.lock.schema.json) |
| Card assets · assets/manifest.json | [JSON Schema](contracts/schemas/assets-manifest.schema.json) |
| Card root · optional game and hosting fields | [JSON Schema](contracts/schemas/card.schema.json) |

The schemas use Draft 7. Register [the shared definitions](contracts/schemas/shared.schema.json) alongside the individual schemas before compiling. Use the [manifest types](contracts/manifests.d.ts) for TypeScript consumers and the [game and adapter interfaces](contracts/game.d.ts) for runtime integration.

## File and hosting rules

- File paths in the manifests are relative to their respective source directories. Keep the original path text in the manifest. Encode each path segment when constructing a URL.
- A local asset manifest can omit an entry's URL. Push writes each entry's URL into the bootstrap manifest. Library URLs are absolute HTTPS URLs. GitHub relay URLs start with /gh/ and resolve at runtime against the card sandbox origin.
- Card hosting retains the author's repo, ref and root. For GitHub hosting, the pushed lock also includes hosting.github.commit as a full lowercase commit hash, including when the card declares zero components. This pin is optional in a local lock before the first push.
- After schema validation, consumers check invariants that depend on multiple fields or remote content. Verify SPDX identifiers, dependency ranges, unique file paths, lock directory and source identity, actual file sizes and hashes, and that deployed manifest URLs match their entry hashes and sizes. Check image sizes and the component's combined and critical-path size limits against the real files.
- A card's listed components represent author declarations. The public catalog can match declared source, component ID, version, commit and manifest hash to an approved version.

## GitHub relay

Build the path as /gh/{owner}/{repo}/{commit}/{encodedPath}?h={sha256}&n={bytes}&s={signature}.
The owner, repository, commit and SHA-256 are lowercase. Normalize the path before signing. Encode each path segment as UTF-8 using RFC 3986, with uppercase hex and literal slashes between segments. Decode and validate it exactly once when reading the request. Write the byte count as unsigned base 10 without leading zeros.

Sign the UTF-8 bytes of {owner}/{repo}/{commit}/{encodedPath}?h={sha256}&n={bytes} with HMAC-SHA256. The signature uses unpadded base64url. The optional &relay=1 stays outside the signature and asks the Worker to proxy the fetch. See the [shared signature fixture](contracts/relay-signature-vector.json).

Worker errors use an { "error": { "code": "...", "retryAfter": 30 } } body and the X-HR-Relay-Error header. The retryAfter field is optional and measured in seconds. The [status table](contracts/relay-errors.json) maps each code to its HTTP status.

## Verification

Run npm ci and npm test. CI compiles the TypeScript interfaces, checks manifest cases and verifies the shared relay fixture.
