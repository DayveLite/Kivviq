#!/usr/bin/env bash
# Java side of the cross-language conformance scenario (schemas/conformance/SCENARIO.md).
# Works from any directory, offline. stdout is only JSON lines; everything else goes to stderr.
set -e
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/kivviq-java-conformance.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT
javac --release 17 -nowarn -d "$OUT" "$HERE"/src/main/java/dev/kivviq/*.java "$HERE"/conformance/Conformance.java >&2
java -cp "$OUT" Conformance
