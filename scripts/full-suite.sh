#!/bin/sh
# Every test there is: unit, the rules, the local build in a
# browser, and the shared build against the emulator.
#
#   WORKERS=4 npm run test:full
#
# Has its own ports and its own emulator (full-suite-emu, left running because
# it takes a minute to start), so it can run beside a dev server or another
# suite. Stops only what it started.
cd "$(dirname "$0")/.." || exit 1
LOGS=dist-full-logs; rm -rf "$LOGS"; mkdir -p "$LOGS"
export WORKERS="${WORKERS:-4}" EMULATOR_HOST=127.0.0.1:8081 AUTH_EMULATOR_HOST=127.0.0.1:9098
IMAGE=mcr.microsoft.com/playwright:v1.55.0-noble
MODULES="$(readlink -f node_modules)"; ROOT="$(dirname "$MODULES")"
# A run by hand as root leaves files this one cannot replace.
docker run --rm -v "$PWD":/w --entrypoint rm "$IMAGE" -rf /w/test-results
START=$(date +%s)
took() { echo "$1: $(($(date +%s) - $2))s"; }

if ! docker ps --format '{{.Names}}' | grep -qx full-suite-emu; then
  docker run -d --rm --name full-suite-emu --network host -e EMULATOR_CONFIG=firebase.full.json \
    -v "$PWD":/work -v "$ROOT":"$ROOT":ro -w /work node:20-alpine sh /work/scripts/firestore-emulator.sh >/dev/null
fi

until curl -s -o /dev/null "http://$EMULATOR_HOST" && curl -s -o /dev/null "http://$AUTH_EMULATOR_HOST"; do sleep 1; done
[ -f public/seed-snapshot.json ] || npm run seed:snapshot >"$LOGS/seed.log" 2>&1

# None of these needs a browser, so they run side by side.
T=$(date +%s)
env VITE_BACKEND=local VITE_FIREBASE_EMULATOR= VITE_FIREBASE_PROJECT_ID= VITE_FIREBASE_API_KEY= \
  VITE_FIREBASE_AUTH_DOMAIN= VITE_FIREBASE_APP_ID= VITE_FIREBASE_STORAGE_BUCKET= \
  VITE_FIREBASE_MESSAGING_SENDER_ID= npx vite build --outDir dist-full >"$LOGS/build-local.log" 2>&1 & A=$!
sh scripts/build-firebase.sh dist-full-fb >"$LOGS/build-shared.log" 2>&1 & B=$!
npx vitest run --config vitest.rules.config.js >"$LOGS/rules.log" 2>&1 & C=$!
npx vitest run >"$LOGS/unit.log" 2>&1 & D=$!
STATUS=0
wait $C || STATUS=1; wait $D || STATUS=1
wait $A || { echo "local build FAILED"; tail -20 "$LOGS/build-local.log"; exit 1; }
wait $B || { echo "shared build FAILED"; tail -20 "$LOGS/build-shared.log"; exit 1; }
took "builds, unit and rules" "$T"

node tests/support/serve.mjs dist-full 4183 >"$LOGS/serve-local.log" 2>&1 & S1=$!
node tests/support/serve.mjs dist-full-fb 4184 >"$LOGS/serve-shared.log" 2>&1 & S2=$!
trap 'kill $S1 $S2 2>/dev/null' EXIT

T=$(date +%s)
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e NO_UPDATE_NOTIFIER=1 --name full-suite-pw \
  -v "$PWD":"$PWD" -v "$ROOT":"$ROOT":ro -w "$PWD" \
  -e NO_WEBSERVER=1 -e PORT=4183 -e SHARED_PORT=4184 -e WORKERS -e EMULATOR_HOST "$IMAGE" \
  npx playwright test --config playwright.full.config.js "$@" >"$LOGS/browser.log" 2>&1 || STATUS=1
took "browser" "$T"

grep -hE "^ +(Tests|[0-9]+ (passed|failed|skipped|flaky))" "$LOGS/unit.log" "$LOGS/rules.log" "$LOGS/browser.log"
grep -hE "✘| FAIL " "$LOGS/unit.log" "$LOGS/rules.log" "$LOGS/browser.log"
took "all in" "$START"
exit $STATUS
