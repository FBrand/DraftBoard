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
| 15 roster players have the club `KC` (old: none) | fixes a fault of the old script |
| Veterans have draft year, round and pick; 38 positions and 27 schools filled | accepted, more is known |
| `setup/facts` marker not written | accepted, only the old script read it |
| Invites and author address and date missing | the script adds them |
| Example remarks | same text, other timestamps |

Open: the consensus tiers match neither file order under my check, old and new
alike; find out why before the old path goes. Nothing changes on the live
project until somebody reseeds it.

## Step 2. Nothing writes past the repository

`evaluations.js`, `prospectStore.js`, `stageStore.js` and `seasonInit.js` use
the repository (`ready`, `docs`, `commitMany`) instead of `appStore`.

Deleted: `appStore.js`, `storeRegistry.js`, `repository.superseding`,
`writeFailed`, and what only tests call (`discardPending`, `refusedWrites`,
`storedDocs`, `query`; each checked for callers first).

To check in review: a read before `ready` on a shared backend. `store.view`
answered with the visitor's own documents; `repository.docs` answers null. All
four callers open the collection first.

## Step 3. One write machine

The repository keeps the queue, the retries, the ordering of answers and the
refusals: it has the tests and the handling the store's copy lacks. The store
keeps only its two layers.

- `store.js`, `storeAdapter.js` and `contract.js` become one module,
  `data/layeredAdapter.js`: an adapter over an adapter, holding `shared` (what
  the backend said) and `mine` (this person's own work, saved in the browser).
- Removed: `unsent` and `refused` in the store, watermarks, `since`, `removed`,
  `complete`, capabilities, `DOC_VERSION`, `fromLegacyAdapter`,
  `verifyBackend`.
- Kept: the saved file's format and name; `unsent` entries found in an old file
  are handed once to the repository's queue; stranded writes and their dialog.
- The repository writes its queue at once (`GRACE_MS` 250 becomes 0), because it
  is now the only record of a write in flight. It writes nothing when a write
  settles first, as on the local build.

Risk: this carries the live draft. `writeRaces`, `writeFailure`, `retryQueue`,
`unacknowledgedWrite`, `ownLayersPersist`, `expertVsViewer`, the rules suite and
the shared browser tests must pass unchanged, apart from how a test builds the
store.

## Step 4. The import cycle

A leaf module `data/who.js` holds "who is signed in" and "is this an expert";
`auth.js` sets it, `backend.js` reads it. The cycle drops from 18 modules to 5
(measured). Then the retyped constants in `boardEntries.js` and other
workarounds that are no longer needed go.

Risk: if nothing sets it, every write is filed as a visitor's own, silently. A
test asserts that the app's entry imports `auth.js` and that an expert's write
reaches the backend.

## Step 5. The picks are one list

- `utils/draftMoves.js`: draft, sign, swap, undo latest, reset, import and feed
  as pure functions over `{drafted, ourPicksLeft, currentPick, remotePicks}`.
- `useDraftState` holds that state and the board's pool. The board's drafted
  marks and "your picks" are derived from `drafted` (`reconcileDraft`), not
  stored beside it.
- The hook keeps loading, following, saving, sounds and Live Sync polling.

Live Sync's side effects inside a state updater disappear with this.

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

## Step 8. No tick counters, and no reload on air

- `hooks/useCollections(paths)` (`useSyncExternalStore` over
  `repository.subscribe`) replaces the tick counters that stand in for "the data
  changed".
- Switching board on Draft and UDFA, and switching between the lead's draft and
  your own, happen in place.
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
