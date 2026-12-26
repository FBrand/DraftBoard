#!/bin/sh
# Builds the CSV version. It reads its data from a folder beside it, copied from
# data-example/ unless VITE_DATA_URL points elsewhere.
#
# The Firebase variables are blanked: Vite loads .env.local for every build, and
# a build that never talks to that project should not carry its identifiers.
#   sh scripts/build-csv.sh <outDir> [extra vite args...]
set -e
OUT="${1:-dist-csv}"
shift 2>/dev/null || true
cd "$(dirname "$0")/.."
VITE_BACKEND=csv \
VITE_STORAGE_PREFIX=csv: \
VITE_DATA_URL="${VITE_DATA_URL:-data/}" \
VITE_FIREBASE_PROJECT_ID= VITE_FIREBASE_API_KEY= VITE_FIREBASE_AUTH_DOMAIN= VITE_FIREBASE_APP_ID= \
VITE_FIREBASE_EMULATOR= VITE_FIREBASE_AUTH_EMULATOR= VITE_FIREBASE_STORAGE_BUCKET= VITE_FIREBASE_MESSAGING_SENDER_ID= \
  npx vite build --outDir "$OUT" "$@"
# Starting data of the local build, not of this one.
rm -f "$OUT/seed-snapshot.json"
if [ "${VITE_DATA_URL:-data/}" = data/ ]; then
  (cd data-example && find . -iname '*.csv' | sed 's|^\./||' | LC_ALL=C sort) | while IFS= read -r file; do
    mkdir -p "$OUT/data/$(dirname "$file")"
    cp "data-example/$file" "$OUT/data/$file"
    echo "$file"
  done > "$OUT/index.tmp"
  mv "$OUT/index.tmp" "$OUT/data/index.txt"
fi
