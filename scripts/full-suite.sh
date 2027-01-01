#!/bin/sh
# Every test there is: unit, the rules, the default (CSV) build in a
# browser, and the shared build against the emulator.
#
#   npm run test:full
#   npm run test:full -- loadPicks udfaImport    only these browser tests
#
# Everything here runs at the lowest priority, so other work keeps its speed.
# Has its own ports and its own emulator, so it can run beside a dev server or
# another suite. Leaves only the login emulator (full-suite-auth) running.
cd "$(dirname "$0")/.." || exit 1
renice -n 19 $$ >/dev/null
# One at a time on this machine, whichever worktree: they share ports and the database.
# What it starts in the background does not hold the lock, so nothing left over can.
exec 9>/tmp/draftboard-full-suite.lock
flock -n 9 || { echo "Another full suite is running; waiting for it."; flock 9; }
LOGS=dist-full-logs; rm -rf "$LOGS"; mkdir -p "$LOGS"
export WORKERS="${WORKERS:-3}" EMULATOR_HOST=127.0.0.1:8081 AUTH_EMULATOR_HOST=127.0.0.1:9098
IMAGE=mcr.microsoft.com/playwright:v1.55.1-noble
MODULES="$(readlink -f node_modules)"; ROOT="$(dirname "$MODULES")"
# A run by hand as root leaves files this one cannot replace.
docker run --rm -v "$PWD":/w --entrypoint rm "$IMAGE" -rf /w/test-results
took() { echo "$1: $(($(date +%s) - $2))s"; }

# Java and the emulator, kept in an image: fetching them took over a minute.
EMULATOR_IMAGE=draftboard-emulator
if ! docker image inspect "$EMULATOR_IMAGE" >/dev/null 2>&1; then
  docker rm -f full-suite-emu-build >/dev/null 2>&1
  docker run --name full-suite-emu-build -v "$PWD":/work -v "$ROOT":"$ROOT":ro -w /work node:20-alpine \
    sh -c "apk add -q openjdk21-jre-headless && ./node_modules/.bin/firebase setup:emulators:firestore" >"$LOGS/image.log" 2>&1 \
    && docker commit full-suite-emu-build "$EMULATOR_IMAGE" >/dev/null
  docker rm -f full-suite-emu-build >/dev/null 2>&1
fi
START=$(date +%s)
# The database: a new one every run, because it slows down the longer it lives,
# until tests time out. Started without firebase-tools, which logs every request.
docker rm -f full-suite-pw full-suite-emu >/dev/null 2>&1
# Servers of a run that was killed: they would serve this one an old build.
pkill -f '^node tests/support/serve.mjs dist-full'
start_emulator() {
    docker run -d --rm --name full-suite-emu --network host "$EMULATOR_IMAGE" \
      nice -n 19 sh -c 'exec java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -jar /root/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --host 127.0.0.1 --port 8081 --websocket_port 9151' >/dev/null
}
start_emulator
trap 'docker rm -f full-suite-pw full-suite-emu >/dev/null 2>&1; kill $S1 $S2 $S3 $WATCH 2>/dev/null' EXIT
# Cut off from outside, it still clears up after itself.
trap 'exit 1' INT TERM HUP
# A run may take 8 minutes (LIMIT, in seconds, for the go-live parts on GitHub). One that would take longer has failed, whatever it would have said.
( sleep $((START + ${LIMIT:-480} - $(date +%s))) >/dev/null 2>&1 && echo "FAILED: stopped at the ${LIMIT:-480} seconds a run may take" && kill $$ ) 9>&- & WATCH=$!
# Logins: left running. It takes two minutes to start and does not slow down.
if ! docker ps --format '{{.Names}}' | grep -qx full-suite-auth; then
  docker run -d --rm --name full-suite-auth --network host -v "$PWD":/work -v "$ROOT":"$ROOT":ro -w /work "$EMULATOR_IMAGE" \
    ./node_modules/.bin/firebase emulators:start --config firebase.full.json --only auth --project demo-draftboard >/dev/null
fi
until curl -s -o /dev/null "http://$EMULATOR_HOST" && curl -s -o /dev/null "http://$AUTH_EMULATOR_HOST"; do sleep 1; done
# Always built anew: an old one lying about hid that the seeder no longer ran.
npm run seed:snapshot >"$LOGS/seed.log" 2>&1 || { echo "seeder FAILED"; grep -v "^ *at " "$LOGS/seed.log" | tail -8; exit 1; }

# The builds and the unit tests run side by side.
T=$(date +%s)
# The builds take turns: Vite allows one at a time per folder.
{ env VITE_BACKEND= VITE_DATA_URL= VITE_DATA_LIST= VITE_FIREBASE_EMULATOR= VITE_FIREBASE_PROJECT_ID= VITE_FIREBASE_API_KEY= \
  VITE_FIREBASE_AUTH_DOMAIN= VITE_FIREBASE_APP_ID= VITE_FIREBASE_STORAGE_BUCKET= \
  VITE_FIREBASE_MESSAGING_SENDER_ID= npx vite build --outDir dist-full >"$LOGS/build-local.log" 2>&1 || { echo "local build FAILED"; tail -20 "$LOGS/build-local.log"; exit 1; }
sh scripts/build-firebase.sh dist-full-fb >"$LOGS/build-shared.log" 2>&1 || { echo "shared build FAILED"; tail -20 "$LOGS/build-shared.log"; exit 1; }
sh scripts/build-csv.sh dist-full-csv >"$LOGS/build-csv.log" 2>&1 || { echo "CSV build FAILED"; tail -20 "$LOGS/build-csv.log"; exit 1; }; } 9>&- & A=$!
D=
if [ $# -eq 0 ]; then
  npx vitest run >"$LOGS/unit.log" 2>&1 9>&- & D=$!
fi
STATUS=0
[ -z "$D" ] || wait $D || STATUS=1
wait $A || exit 1
# The rules by themselves: beside the builds and the unit tests their large writes
# time out, and beside the browser tests they time out on each other's locks.
if [ $# -eq 0 ]; then
    npx vitest run --config vitest.rules.config.js >"$LOGS/rules.log" 2>&1 9>&- & C=$!
    wait $C || STATUS=1
fi
took "builds, unit and rules" "$T"

# A new database for the browser tests: one that has served the rules tests is
# slower, and late in a run the shared tests then time out together.
if [ $# -eq 0 ]; then
    docker rm -f full-suite-emu >/dev/null 2>&1
    start_emulator
    until curl -s -o /dev/null "http://$EMULATOR_HOST"; do sleep 1; done
fi

node tests/support/serve.mjs dist-full 4183 >"$LOGS/serve-local.log" 2>&1 9>&- & S1=$!
node tests/support/serve.mjs dist-full-fb 4184 >"$LOGS/serve-shared.log" 2>&1 9>&- & S2=$!
node tests/support/serve.mjs dist-full-csv 4185 >"$LOGS/serve-csv.log" 2>&1 9>&- & S3=$!

T=$(date +%s)
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e NO_UPDATE_NOTIFIER=1 --name full-suite-pw \
  -v "$PWD":"$PWD" $([ "$ROOT" = "$PWD" ] || echo "-v $ROOT:$ROOT:ro") -w "$PWD" \
  -e NO_WEBSERVER=1 -e PORT=4183 -e SHARED_PORT=4184 -e CSV_PORT=4185 -e WORKERS -e EMULATOR_HOST "$IMAGE" \
  nice -n 19 node node_modules/playwright/cli.js test --config playwright.full.config.js "$@" >"$LOGS/browser.log" 2>&1 9>&- & P=$!
# Waited for, not run in front: a signal is only heard while waiting.
wait $P || STATUS=1
took "browser" "$T"

grep -shE "^ +(Tests|[0-9]+ (passed|failed|skipped|flaky))" "$LOGS/unit.log" "$LOGS/rules.log" "$LOGS/browser.log"
grep -shE "✘| FAIL " "$LOGS/unit.log" "$LOGS/rules.log" "$LOGS/browser.log"
took "all in" "$START"
exit $STATUS
