#!/bin/sh

set -eu

fixture=${1:?Webref checkout path is required}
root=${PALIM_REPOSITORY_ROOT:-$(git rev-parse --show-toplevel)}
output="$root/packages/css/src/generated-definitions.json"
temporary=$(mktemp)

trap 'rm -f -- "$temporary"' EXIT HUP INT TERM

license=$(node -p "JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).license" "$fixture/package.json")
if [ "$license" != "MIT" ]; then
  printf 'unsupported Webref license: %s\n' "$license" >&2
  exit 1
fi

node --import tsx \
  "$root/tools/css/generate-definitions.ts" \
  "$fixture/ed/css.json" \
  "$temporary"

mv "$temporary" "$output"
trap - EXIT HUP INT TERM
