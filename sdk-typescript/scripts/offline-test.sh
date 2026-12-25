#!/usr/bin/env bash
# Run the test suite without npm install: compile with whatever TypeScript is installed into a temp
# directory outside the repository, then run node:test. Usage: scripts/offline-test.sh [test-file-glob]
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/toolchain.sh"

OUT="$(mktemp -d "${TMPDIR:-/tmp}/kivviq-ts-test.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT

kivviq_build "$OUT" src test
cd "$OUT"
"$NODE" --test --test-reporter=spec ${1:-"js/test/*.test.js"}
