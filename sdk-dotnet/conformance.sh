#!/usr/bin/env bash
# Cross-language conformance scenario (schemas/conformance/SCENARIO.md) for the .NET SDK.
# Works from any directory. Stdout carries only JSON lines; build output and logs go to stderr.
#
#   python3 schemas/conformance/run.py dotnet
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v dotnet >/dev/null 2>&1; then
  for dir in /usr/share/dotnet /usr/lib/dotnet "$HOME/.dotnet" /usr/local/share/dotnet; do
    if [ -x "$dir/dotnet" ]; then PATH="$PATH:$dir"; break; fi
  done
fi
command -v dotnet >/dev/null 2>&1 || { echo "dotnet is not installed" >&2; exit 1; }

export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1

OUT="$(mktemp -d "${TMPDIR:-/tmp}/kivviq-dotnet-conformance.XXXXXX")"
trap 'rm -rf "$OUT"' EXIT

# Build output must not reach stdout (the runner parses it), hence 1>&2.
dotnet build "$HERE/Kivviq.Conformance/Kivviq.Conformance.csproj" -c Release -o "$OUT" -p:UseAppHost=false --nologo -v quiet 1>&2
dotnet "$OUT/Kivviq.Conformance.dll"  # not exec: the EXIT trap must run to remove $OUT
