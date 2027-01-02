# Tests

Two suites, split by what the test actually needs.

**`tests/unit/` — Vitest.** Everything that is a
function of values: ranking, identity and name matching, CSV in both directions, draft
phases, the session bundle, board and author records, evaluations, the roster
sync. No DOM. `setup.js` supplies a twenty-line `localStorage` — not jsdom,
because nothing here touches a document.

It talks to **nothing over the network**, and that had to be made explicit.
Vite loads `.env.local` for tests exactly as it does for a dev server, and on
this branch that file names the live project — so this suite was reading it. 26
tests failed on ten-second hook timeouts that were network waits dressed as
logic failures, and tests changed verdict depending on which files ran beside
them. `vitest.config.js` pins `VITE_BACKEND=memory`.

`memory` rather than `local`, deliberately: `memoryAdapter` has no `loadSync`,
so "this collection has not been read yet" stays distinguishable from "this
collection is empty". Several real bugs have turned on that difference, and the
local adapter collapses it by filling the cache on read. Because the documents
then live in a Map inside the adapter rather than in `localStorage`, isolation
is `resetMemoryAdapters()`, which `resetStorage()` calls.

**`tests/fast/sharedBackend.spec.js` — against the emulator, with a real
expert.** The rest of the browser suite still builds from `.env.local` and runs
anonymously, which means every write it makes is absorbed by the local overlay:
it can watch a change appear on screen and learn nothing about whether the
database took it. A rule refusing a write looked exactly like one accepting it,
and that is how the shared project sat nearly empty for weeks while every
browser showed a full app.

This spec closes that. It reads back over REST with the emulator owner token,
so it asserts what is STORED rather than what the page believes:

```bash
npm run emulator                  # Firestore + auth, project demo-draftboard
npm run seed:firestore -- --project demo-draftboard --host 127.0.0.1:8080 --wipe
npm run build:firebase            # dist-fb, pointed at the emulator
npx vite preview --outDir dist-fb --port 4173
NO_WEBSERVER=1 npx playwright test --config playwright.fast.config.js tests/fast/sharedBackend.spec.js
```

The expert session comes from `__testSignIn`, which `firebaseApp.js` exposes
ONLY inside its emulator branch — a build-time flag, so it is absent from a
production bundle (checked by grepping both). The auth emulator mints a
google.com identity from an unsigned JSON id_token, and `inviteExpert()` writes
the `email2author` row with the owner token, because creating one demands the
caller name themselves as the inviter and the first expert on an empty project
can only ever come from outside.

It caught a real bug on its first run: the seeder serialised a depth chart
row's empty slots as bare `null` instead of `{nullValue:null}`, because the
slots array is SPARSE and `map` skips holes. The live service accepted it;
the emulator refused the commit. That had shipped and nothing noticed.

The remaining specs are NOT yet moved onto this — see The budget.

**`tests/fast/` — Playwright.** What only a browser can
prove: drag-and-drop, clipping and stacking, a modal opening off-screen, a link
restoring what it says, a layout collapsing at the wrong width — and **wiring**,
which is the category that keeps costing real bugs. A rollover carried nothing
into a new season while fifteen unit tests passed over it, because they read
and wrote a store the app does not use. Unit tests cannot tell you that two
modules disagree about where the data lives; only driving the app can.

Its time limit is under The budget.

**`tests/audit/` — the sweep. Not part of `npm test`.** It LOOKS for problems
rather than asserting their absence: content escaping the viewport, controls
with no accessible name, text spilling out of its own box, console errors,
every stage at four widths. It passes while reporting problems, which is
exactly what a regression test must never do — so it is a tool to read, not a
gate. It also costs about a third of the browser budget for something that
cannot fail.

**`tests/rules/` — the Firestore rules, against the emulator. Not part of
`npm test`.** Everything else can only prove a rule EXISTS for an address;
this proves what the rules PERMIT. It found two real bugs the moment it first
ran: the rules read `ownerId` on documents that store `o`, which does not deny
quietly but raises an error and denies everything; and Firestore refuses a
nested array, so the remark shape could not have been stored at all.

It needs a JVM and a container, and a suite that cannot run everywhere is a
suite that stops being run — so it is a separate command:

```bash
docker run -d --rm --name fsemu --network host -v "$PWD":/work -w /work \
  node:20-alpine sh /work/.audit/emulator.sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run test:rules
```

firebase-tools 15 wants Java 21; the JDK comes from the image so nothing is
installed on the host.

**The app against an adapter with no `loadSync`.** Every synchronous read in
this app is served by localStorage answering instantly, and no network can do
that — `memoryAdapter` omits `loadSync` on purpose, and its header claims the
omission is what makes those reads reveal themselves. That claim went untested
by actually running the app until it was the last thing standing between here
and Firebase.

It holds. Every stage fills from asynchronous loads alone — free agency 77
slots, scouting 328 rows, the draft 217 cards, UDFA 9, the roster 91 — nothing
bypasses the adapter into localStorage, and there are no console errors.

```bash
VITE_BACKEND=memory npm run build:memory
npx vite preview --outDir dist-mem --port 4174
docker run --rm --network host -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.55.1-noble node /work/.audit/noLoadSync.mjs
```

```bash
npm test                     # unit + browser, in order
npm run test:unit
npm run test:browser:docker  # the normal way to run the browser suite here
npm run test:audit:docker    # the sweep, when you want to go looking
```

The box is memory-bound rather than CPU-bound: 8 cores but ~1.8GB free with
four workers already swapping. More workers make it slower, not faster.

The npm `playwright` package is installed with
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` because this host is memory-constrained;
the browsers come from the Docker image.

## Why it is shaped this way

There used to be one suite: 87 browser tests, `tests/*.spec.js`, around 40
minutes. Most of them were driving a browser to check something that was never
about the browser — that a CSV round-trips, that a rank is derived correctly,
that an import rejects a bad file. Each paid a ~20 second app boot to do it.

Those moved to Vitest, where they run in milliseconds, and the browser suite
kept the cases that earn their cost. The old suite was deleted only once the
new ones covered the same ground; see the commit that removed it for the
case-by-case mapping.

Two things keep the browser suite fast:

- **`globalSetup.js` boots the app once** and snapshots the state it settles
  on. A cold start fetches three rankings files, a 91-slot roster, the facts
  seed and the draft, and resolves ~700 players into the registry. That
  bootstrap is identical every time and is itself covered by unit tests, so
  paying for it 87 times bought nothing. Tests that need a cold or wiped app
  clear storage themselves — `openCold` in `helpers.js`.
- **Tests are dense.** Several old cases become one test, because the boot
  dominates the cost and assertions are nearly free. A test named for three
  things is deliberate.

## Running everything

```bash
npm run test:smoke          # five browser tests, under a minute with the builds: after every change to the app
npm run test:quick          # the related unit tests and a build
npm run test:full            # unit, rules, and both browser suites; before a push
npm run test:full -- loadPicks udfaImport   # only these browser tests; while working
```

`test:full` builds both versions of the app, starts its own emulator (8081 and
9098) and servers (4183 and 4184), and stops all but the login emulator. Logs are in
`dist-full-logs/`. The first run also makes a Docker image for the emulator.

What keeps it affordable, and what to keep true when adding to it:

- **A small class by default.** `openWarm` loads 159 players, not 720, because
  a page load costs what the board on it costs. Pass `{ full: true }` for a test
  about size: scrolling, layout, a whole draft.
- **A project of its own per worker.** Shared tests import `test` from
  `tests/shared/harness.js`, which seeds a fresh one before each test. They run in
  any order and put nothing back.
- **A fresh database emulator per run.** It slows down as it ages: after three
  hours every shared test timed out against it. The login emulator takes two
  minutes to start and does not, so that one (`full-suite-auth`) stays up.
- **Unit files share their modules.** One that replaces or reloads a module goes
  in `ALONE` in `vitest.config.js`.
- **Outside hosts are blocked by a browser flag**, not `page.route`, which turns
  the browser cache off.

## The budget

**Ten minutes, all in, is the hard limit.** Targets: under 5 minutes for
Playwright, under 1 minute for the unit tests.

Measured 24 December with 4 workers: 13 minutes all in, down from about
30, of which the browser is 10. Two minutes more when the login emulator has to
start. Still over. The
box is the limit: it swaps, and it loses up to a fifth of its CPU to its host,
so the same run varies by minutes. Five workers were no faster than four.

If the browser suite creeps up, the first question is whether the new test
needed a browser at all, not whether to raise the limit. The second is whether
it can be a step of a test that already opens that screen.

## Writing a browser test

- `openWarm(page, tab)` — the app with the snapshot already in storage.
  The guard inside it is load-bearing: `addInitScript` runs before *every*
  navigation, so without it a `page.reload()` re-injected the snapshot and
  silently undid whatever the test had just done.
- `openCold(page, tab)` — nothing in storage, the bootstrap path.
- `dragTo`, `slotNames`, `trackErrors` — see `helpers.js`.

Assert what a person would notice, and say why in a comment when the reason
is not obvious from the name. Several tests here exist because of a specific
bug; the comment naming it is the reason the test is still the right shape.

## The go-live suite (`tests/golive/`)

Every action on screen, with a good and two bad cases each. It runs on GitHub in parts when a
pull request into `firebase0.2` is opened or reopened (`.github/workflows/golive.yml`), never whole on
a developer's machine. The regular browser suites run with it, and a comment on the
request names every failed test. `Result` is red for one that is not listed in `tests/golive/REDS.md`.
For a change, `node tests/golive/trace/which.mjs` names the files to run.
