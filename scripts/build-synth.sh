#!/usr/bin/env bash
# Builds the adaptive-music synthesizer to dist/adaptive_synth.wasm. The wasm is
# committed; CI runs this again and fails if the bytes differ. Needs the Rust
# toolchain pinned in synth/rust-toolchain.toml.
set -euo pipefail
dir="$(cd "$(dirname "$0")/../components/adaptive-music" && pwd)"
cd "$dir/synth"
RUSTFLAGS="--remap-path-prefix=$dir=. --remap-path-prefix=$HOME=~" \
  cargo build --release --locked --target wasm32-unknown-unknown
mkdir -p "$dir/dist"
cp target/wasm32-unknown-unknown/release/adaptive_synth.wasm "$dir/dist/adaptive_synth.wasm"
