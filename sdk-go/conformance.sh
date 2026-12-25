#!/usr/bin/env bash
# Cross-language conformance scenario (schemas/conformance/SCENARIO.md) for the Go SDK.
# Works from any directory and offline (standard library only). Stdout carries only
# JSON lines; build output and logs go to stderr.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v go >/dev/null 2>&1; then
  for dir in /usr/local/go/bin /usr/lib/go/bin "$HOME/go/bin"; do
    if [ -x "$dir/go" ]; then PATH="$PATH:$dir"; break; fi
  done
fi
command -v go >/dev/null 2>&1 || { echo "go is not installed" >&2; exit 1; }

# Never reach for the network or a different toolchain.
export GOPROXY=off GOTOOLCHAIN=local GO111MODULE=on CGO_ENABLED=0

OUT="$(mktemp -d "${TMPDIR:-/tmp}/kivviq-go-conformance.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT

cd "$HERE"
go build -buildvcs=false -o "$OUT/harness" ./internal/conformance 1>&2
"$OUT/harness"  # not exec: the EXIT trap must run to remove $OUT
