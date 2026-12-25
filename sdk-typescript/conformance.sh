#!/usr/bin/env bash
# Cross-language conformance scenario (schemas/conformance/SCENARIO.md) for the TypeScript SDK.
# Works from any directory and offline. Stdout carries only JSON lines; everything else goes to stderr.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/toolchain.sh
source "$HERE/scripts/toolchain.sh"

OUT="$(mktemp -d "${TMPDIR:-/tmp}/kivviq-ts-conformance.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT

kivviq_build "$OUT" src conformance
"$NODE" "$OUT/js/conformance/harness.js"  # not exec: the EXIT trap must run to remove $OUT
