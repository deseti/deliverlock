#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export RUSTUP_HOME="${RUSTUP_HOME:-$ROOT/.tools/rustup}"
export CARGO_HOME="${CARGO_HOME:-$ROOT/.tools/cargo}"
export PATH="$CARGO_HOME/bin:$PATH"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-1}"
cd "$ROOT/contracts"
STELLAR_CLI_VERSION="${STELLAR_CLI_VERSION:-30.0.1}" cargo build --release --target wasm32v1-none -p deliverlock
