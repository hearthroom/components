# Harbor game template card

The official game template card for the game core and the two engine adapters. This
folder is the shared source; `scripts/build-demo-card.mjs` builds a complete
card folder for one engine and one hosting choice:

    node scripts/build-demo-card.mjs --engine phaser --hosting library --out <dir>
    node scripts/build-demo-card.mjs --engine three --hosting library --out <dir>
    node scripts/build-demo-card.mjs --engine phaser --hosting github \
      --repo <owner>/<repo> --ref main --root assets --out <dir>

The build copies the components at this repository's current commit into
assets/components/, writes hearthroom.lock.json and assets/manifest.json, copies
the harbormaster context and the weather tool from community/template-harbor, and
inlines launch.mjs into rules.json with the asset manifest.

- Library hosting: the manifest inside the launch rule lists each file as a
  relative path under the card's asset folder. `hearthroom card push` uploads
  those files and rewrites the paths to their library URLs.
- GitHub hosting: the manifest leaves the URLs out. The card needs a push that
  pins the commit, gets a signature for each file and writes the signed /gh/
  paths into the launch rule's manifest, between the hr:manifest markers.
  Until push supports GitHub hosting, this build does not load.

The art in art/ and all player-facing text are placeholders until the art and
copy roles replace them.
