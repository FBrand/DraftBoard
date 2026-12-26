# Plan: restructure, and one reader for the data files

Approved 26 December: questions 2 and 3 of `CODE-REVIEW-2026-12-26.md`.
Base: `01cbb0e`.

## Rules for every step

- The app behaves as before. Each intended difference is listed under its step.
- The app is whole and shippable after every step. One step, one or a few
  commits, reviewed before the next push.
- Tests that describe behaviour stay as they are. A test is changed or deleted
  only where it tests a structure the step removes, and the commit says which.
- Pure logic that moves gets unit tests written from the current behaviour
  before the caller is rewired.
- Old browser data stays readable (question 4 is not answered). Live Sync stays
  (question 5). "Start Clean Slate" stays as it is (question 1).
- No `master`, no rules deploy, no write to the live project.
- `SPEC.md` and `CLAUDE.md` are not edited. Lines of `CLAUDE.md` that become
  wrong are given to the user as replacement text.

## Step 1. The setup script uses the CSV compiler (question 3)

`scripts/seed-firestore.mjs` builds the documents by calling `compile()` on a
data folder, instead of running the app against a memory store.

- The folder is `data-example/` (option `--data <folder>`). It already holds the
  boards with the example remarks, roster, free agency, picks and player facts,
  and `csvCompile.test.js` shows it says what the seed says.
- What the compiler does not make, the script adds: the invite for each
  placeholder author and the author's `.local` address (`--wipe` recognises
  placeholders by it), and `--boards public`.
- The script still runs with `VITE_BACKEND=memory`: the compiler imports the
  registry and with it the repository, which would otherwise follow `.env.local`.
- Kept as they are: arguments, upload, `--wipe`, `--admin`, confirmation,
  `--snapshot`, `--dry-run`.
- Deleted: `scripts/seed/{chart,freeAgency,initialBoards,playerFacts,seedBoard,
  stampPools,exampleEvaluations}.js`, and the files in `seed-data/` that
  `data-example/` duplicates. `depth_chart_rows.json` stays. The `fetch-*` and
  `build-*` scripts stay and are pointed at the new paths.
- Tests that used `seedInitialBoards` get a small fixture in `tests/`.
- Gate before the old path is deleted: a comparison of every collection, old
  snapshot against new, with each difference listed in this file and either
  accepted with a reason or fixed.

Comparison, already run on `01cbb0e` (ids mapped, 1782 documents):

| Difference | Verdict |
|---|---|
| Season, board and author ids derived from year and name (`s_2026`) | accepted |
| Timestamps are 1 January of the season, not the time of seeding | accepted |
| Within a tier, Dan's and Ryan's boards follow their own file (old: the consensus order; 33 of 43 and 28 of 38 tiers) | fixes a fault of the old script |
| 15 players have the club `KC` (old: none): 14 are on `roster.csv`, one only in free agency | 14 right; see below |
| Veterans have draft year, round and pick; 38 positions and 27 schools filled | accepted, more is known |
| `setup/facts` marker not written | accepted, only the old script read it |
| Invites and author address and date missing | the script adds them |
| Example remarks | same text, other timestamps |

One fix in the compiler goes with this step, and so reaches `/csv/` too. Today
both paths give every free-agency candidate the club `KC`, although the facts
file has some elsewhere (Wanya Morris DAL, Jake Haener NYG, Mike Danna BUF,
Robert Tonyan PIT). The club comes from the picks, then the roster, then the
facts file, and from free agency only when nothing else names one.

The consensus board has rounds and no tiers; old and new both keep its file's
order. Nothing changes on the live project until somebody reseeds it.

Built. Beyond the text above:

- `checkRankings.mjs` and its test are gone: the compiler reports a player
  listed twice, and a test holds it to that for boards.
- `evaluations_kc_2026.csv` moved to `tests/fixtures/`: it is a test of the
  import, not seed data.
- A second compiler fault, found by the test without ids: rows with a position
  it does not know (`PK`) were split into two players when only one stated a
  draft year, and the facts row was dropped.
- `csvCompile.test.js` no longer compares with the seed, which is now its own
  output. It pins counts, the order within tiers and ids against no ids.

## Step 2. Nothing writes past the repository

`evaluations.js`, `prospectStore.js`, `stageStore.js` and `seasonInit.js` use
the repository instead of `appStore`. Two things `appStore` does that the
repository does not yet:

- **Asking again.** `store.ready` asks the backend on every call,
  `repository.ready` once per page, so a card opened a second time would not
  show what somebody else wrote since (SPEC: others' changes arrive without a
  reload). The four `open…` functions use `repository.reread`.
- **Reading before the load.** `store.view` always answers with an object that
  holds the person's own documents; `repository.docs` can answer null, and
  `ScoutingView` reads remarks while drawing, before they are open. A new
  `repository.view(collection)` never answers null: what is loaded, else the
  own documents over what is known, with writes in flight on top.

Deleted: `appStore.js`, `storeRegistry.js`, `repository.superseding`,
`writeFailed`, and what only tests call (`discardPending`, `refusedWrites`,
`storedDocs`, `query`; each checked for callers first).

`view` decides "loaded" by `hasRead`, not by whether the cache has the
collection: a write puts its document into the cache of a collection never read,
and that must not hide the person's other documents there.

Tests first: remarks written elsewhere between two openings of a card; a
visitor's own remarks before any load; hiding a player before the hidden list is
in.

## Step 3. One write machine

The repository keeps the queue, the retries, the ordering of answers and the
refusals: it has the tests and the handling the store's copy lacks. The store's
`refused` is read by nobody. Its `unsent` is read (by `view`, and by
`restoreQueue` through `pending`) but says nothing the repository does not:
it lays `sending` and `pending` over the same reads.

- `store.js`, `storeAdapter.js` and `contract.js` become one module,
  `data/layeredAdapter.js`: an adapter over an adapter, holding `shared` (what
  the backend said) and `mine` (this person's own work, saved in the browser),
  and per collection whether it was answered or failed, the error, and the
  wait for the first answer of a followed one.
- Removed: `unsent` and `refused` in the store, watermarks, `since`, `removed`,
  `complete`, capabilities, `DOC_VERSION`, `fromLegacyAdapter`,
  `verifyBackend`.
- Kept: the saved file's format and name; stranded writes and their dialog.
- Unsent writes found in an old file are handed once to the repository's queue.
  That includes the file the second store wrote on the local build
  (`db_own_local_v1`).
- The repository saves its queue once per tick, after a send and after an
  answer, in place of the 250 ms wait (`GRACE_MS`): it is now the only record
  of a write in flight. Saving at once per write was measured at 189 MB and
  4.7 s for 1,000 writes; per tick it is written once. A write that settles
  within the tick, as on the local build, writes nothing.
- A queue that cannot be saved while writes are waiting raises the "changes are
  not being kept" notice. Today an expert gets it from the store's file.

Risk: this carries the live draft. `writeRaces`, `writeFailure`, `retryQueue`,
`unacknowledgedWrite`, `ownLayersPersist`, `expertVsViewer`, the rules suite and
the shared browser tests must pass unchanged, apart from how a test builds the
store.

Change in behaviour, its own commit: a listener that dies on the shared build
now reaches the repository. It never did: the adapter handed the callback to
`follow`, which did not take it. A toast says that live updates stopped and to
reload. A refusal stays silent and drops nothing, as today; the code that would
have dropped the collection is gone, since nothing would start its listener
again and an expert whose access is still being confirmed would lose sight of
their own work.

## Step 4. The import cycle

A leaf module `data/who.js` holds "who is signed in" and "is this an expert";
`auth.js` sets it, `backend.js` reads it. The cycle drops from 18 modules to 5
(measured). Then the retyped constants in `boardEntries.js` and other
workarounds that are no longer needed go.

Risk: if nothing sets it, every write is filed as a visitor's own, silently. A
test asserts that the app's entry imports `auth.js` and that an expert's write
reaches the backend, and a Firebase build that asks `who.js` before anything
has set it logs an error.

## Step 5. The picks are one list

- `utils/draftMoves.js`: draft, sign, swap, undo latest, reset, import and feed
  as pure functions over `{drafted, ourPicksLeft, currentPick, remotePicks}`.
- `useDraftState` holds that state and the board's pool. The board's drafted
  marks and "your picks" are derived from `drafted` (`reconcileDraft`), not
  stored beside it.
- The hook keeps loading, following, saving, sounds and Live Sync polling.

Live Sync's side effects inside a state updater disappear with this.

Difference: a pick the lead uses leaves "our picks left" (it used to come back
with the follower's next read).

## Step 6. Chart editing once

- `utils/chartEdits.js`: move a player, move a row, set spots, add a row, place
  a signing, place a candidate. Pure, tested.
- `rosterState.js` and `faState.js` get their loading, following, saving and
  official version from one factory.
- Each view keeps its own state wiring. No shared hook: the roster view is
  fragile.

Difference: a player moved off injured reserve in Free Agency loses the "IR"
arrival, as on the roster.

## Step 7. Board edits out of the views

- `utils/boardEdits.js`: place one, save an entry, reorder, add players, rename
  a player across boards. `ScoutingView` and `PlayerInfoModal` both use it, so
  there is one board editor.
- `ScoutingControls.jsx` is split into one file per part of the card.

Difference: a tier changed on the player card puts the player at the end of the
tier, as in Scouting.

## Step 8. No tick counters, and no reload on air

- `hooks/useCollections(paths)` (`useSyncExternalStore` over
  `repository.subscribe`) replaces the tick counters that stand in for "the data
  changed".
- Switching board on Draft and UDFA, and switching between the lead's draft and
  your own, happen in place. `alone` and `unreadable` in `useDraftState` are
  refs that `editable()` reads; `alone` becomes state, or the buttons keep their
  old answer after switching.
- A reload stays for: season change, "Load Current State" and "Clean Slate",
  session import, merging duplicates, and recovery from an error. Each replaces
  nearly everything, and a reload is the simplest correct way to do that.

## Order, checks, pushes

1 to 8 as numbered. Per step: unit and the affected browser tests while
building, then the diff goes to the Reviewer. A push to `firebase0.2` (which
deploys `/firebase2/`) only for reviewed steps with a green full run.

## Not covered

- The two large view components are not split further than steps 6 to 8 do.
- `repository.js` stays one file.
- Performance is not measured, except that no step may slow the unit suite.
