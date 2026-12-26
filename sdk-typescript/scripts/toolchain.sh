#!/usr/bin/env bash
# Shared by conformance.sh and offline-test.sh. Works offline: it uses node_modules when present and
# otherwise whatever TypeScript and @types/node are installed on this machine. Compiled output always
# goes to a temp directory outside the repository.
#
# After `source`, call:  kivviq_build <out-dir> <include-dir>...   (include dirs relative to the SDK root)

KIVVIQ_SDK_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export KIVVIQ_SDK_ROOT

kivviq_find_node() {
  if command -v node >/dev/null 2>&1; then command -v node; return; fi
  for c in /opt/node22/bin/node /usr/local/bin/node; do [ -x "$c" ] && { echo "$c"; return; }; done
  return 1
}

kivviq_find_tsc() {
  for c in "$KIVVIQ_SDK_ROOT/node_modules/.bin/tsc"; do [ -x "$c" ] && { echo "$c"; return; }; done
  if command -v tsc >/dev/null 2>&1; then command -v tsc; return; fi
  local nodebin; nodebin="$(dirname "$NODE")"
  for c in "$nodebin/tsc" "$HOME/.npm-global/bin/tsc" /home/claude/.npm-global/bin/tsc; do [ -x "$c" ] && { echo "$c"; return; }; done
  return 1
}

# Prints the directory that CONTAINS the "node" types package (a typeRoots entry).
kivviq_find_types_root() {
  local d
  for d in "$KIVVIQ_SDK_ROOT/node_modules/@types" \
           "$(dirname "$NODE")/../lib/node_modules/@types" \
           "$HOME/.npm-global/lib/node_modules/@types" /home/claude/.npm-global/lib/node_modules/@types \
           /opt/*/node_modules/@types; do
    [ -f "$d/node/index.d.ts" ] && { (cd "$d" && pwd); return; }
  done
  return 1
}

kivviq_build() {
  local out="$1"; shift
  NODE="$(kivviq_find_node)" || { echo "kivviq: node not found" >&2; return 1; }
  local tsc types include="" d
  tsc="$(kivviq_find_tsc)" || { echo "kivviq: tsc not found" >&2; return 1; }
  types="$(kivviq_find_types_root)" || { echo "kivviq: @types/node not found" >&2; return 1; }
  for d in "$@"; do include="$include${include:+,}\"$KIVVIQ_SDK_ROOT/$d\""; done
  mkdir -p "$out"
  cat > "$out/tsconfig.json" <<JSON
{
  "compilerOptions": {
    "target": "ES2022", "module": "commonjs", "strict": true, "esModuleInterop": true,
    "skipLibCheck": true, "lib": ["ES2023"], "types": ["node"], "typeRoots": ["$types"],
    "rootDir": "$KIVVIQ_SDK_ROOT", "outDir": "$out/js", "sourceMap": false
  },
  "include": [$include]
}
JSON
  "$tsc" -p "$out/tsconfig.json" >&2
}
