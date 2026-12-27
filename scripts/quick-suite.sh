#!/bin/sh
# Unit tests touched by unpushed changes, then the local build. Over 5 minutes
# is a failure. Everything else, browser tests included, is the full suite's.
cd "$(dirname "$0")/.." || exit 1

if [ "${1:-}" != run ]; then
    start=$(date +%s)
    setsid sh scripts/quick-suite.sh run & suite=$!
    ( sleep 300; echo "OVER 5 MINUTES"; kill -TERM -- -$suite 2>/dev/null ) & watch=$!
    wait $suite; rc=$?
    kill $watch 2>/dev/null
    echo "quick suite: exit $rc after $(($(date +%s) - start))s"
    exit $rc
fi

set -e
changed=$( (git diff --name-only origin/firebase0.2 -- src tests/unit
            git ls-files --others --exclude-standard -- src tests/unit) | sort -u)
echo "== unit"
[ -z "$changed" ] || npx vitest related --run $changed --passWithNoTests --testTimeout 30000 \
    --poolOptions.forks.maxForks=4 --poolOptions.forks.minForks=4
echo "== build"
VITE_BACKEND= VITE_STORAGE_PREFIX= VITE_DATA_URL= VITE_DATA_LIST= VITE_FIREBASE_EMULATOR= npx vite build --outDir dist-fast --emptyOutDir --logLevel error
