# Everything still to do

Sources: all your December messages (266, including the pasted issue lists),
`BUGS.md`, `ROADMAP.md`, `PLAN-2026-12-22.md`, `REBUILD-PLAN.md` and the coverage
table. The plan is built except the relay (K), the reading half of publishing
(O) and I5. Nothing below is started, and listing it is not approval.

## Now

| # | What |
|---|---|
| N1 | (done 25 Dec) `firebase0.2` pushed up to `de1c075` and deployed. |
| N2 | (explained 26 Dec, no fault) "Can only select my own roster while maintaining official": the 2027 official roster has never been published, and "Official" is offered only once something is. The show's 2026 season has both official charts. To get it: claim the 2027 official roster and press `Make official`. |

## A. Ready on your go, nothing to decide

| # | What | Detail |
|---|---|---|
| A1 | Test run is over your limits (10 min in all, Playwright 5, unit 1) | 26 Dec, quiet machine: 12.6 min in all, browser 11.1, unit 58 s beside the builds. With other work beside it: up to 16 min, and unit and database tests time out. See Q4. |
| A2 | Unreliable tests | One database test (more than one batch) failed once; two browser tests need internet for Google fonts; `openPage` (viewer follows the lead) has failed twice; two private-board tests timed out under load. The shared tests left their pages open until 25 Dec (fixed). The two-page lead test failed under load only; its picks arrive late, not never, and its limit is now 90 s. |
| A3 | Vulnerable packages on `firebase0.2` | 48 reported: 4 critical, 19 high. Without development packages: 1 critical, 5 high, all under `firebase`; the critical one belongs to a part the app does not import. The built bundle was not inspected. Separate, tested commit, as you asked. Clearing `vitest` needs a major upgrade. |
| A4 | Stale documents | `ROADMAP.md` still lists rollover, duplicate merging and the draft board following the store as not started. The open parts of `BUGS.md` and the coverage summary are old pictures. |
| A5 | (fixed 26 Dec, a52dbb6) A lead's pick once did not register | The save of the render before the click wrote the old draft over the new pick. |
| A6 | Reads per first visit | About 1,770 on the seed data. Not re-measured against what the app loads now. |
| A7 | Phone test configuration | Most specs failed under `playwright.phone.config.js` for mechanical reasons. Not re-run since September. |
| A8 | Local build wrote 7 records of its own after loading the snapshot | Noted 30 Sep, not re-checked. |
| A9 | The shared build shows no page in a browser that blocks site data | `layeredAdapter` and `storagePrefix` read storage unguarded at start; the old code did too. |
| A10 | Where storage is blocked, the notice says it is full | Same cause as A9. |
| A11 | A page reload during sign-in, seen twice in a test, not reproduced in about 100 repeats | Probably `App.jsx` reloading for another season; a trace there now says which two seasons. |
| A12 | `seed-data/roster_2025_end.csv` and the script that builds it feed nothing since the setup script reads `data-example/` | Delete both, or keep for next season. |
| A13 | A refused write replaces a newer unanswered one of the same record in the saved queue (rare) | A reload at that moment forgets the newer edit. Older than the restructure. |
| A14 | The first board switch after a page load shows every player unplaced for about 0.1 s | Seen by the Reviewer on the shared build; cause not found. Before the restructure the page reloaded there. |
| A15 | "Start Clean Slate" is removed from the menu (26 Dec) | To be rebuilt for several users and several seasons. |

## B. Going live

| # | What |
|---|---|
| B1 | You test `/firebase2/`. |
| B2 | Merge `firebase0.2` into `master` (your go). It brings the newer packages, so `master` needs no update of its own. |
| B3 | Protect `/firebase2/` in `master`'s deploy. You said later (23 Dec); after the merge it may not matter. |
| B4 | Revoke the GitHub token given on 24 December. It lasts 30 days and is in this session's log. |
| B5 | Decide whether `warroomsuite` becomes the live project. |

## C. Later

| # | What | Waits for |
|---|---|---|
| C1 | Replace `localStorage` (IndexedDB or other) | you |
| C2 | Then: discard cached remarks (I5), show storage in use, keep unsaved changes when storage is full, and the limit of three to five seasons per browser | C1 |
| C3 | Relay and snapshot host (K, and the reading half of O). Not needed for going live (your answer, 25 Dec). | you |
| C4 | Version that reads CSV files and writes nothing back. Built 26 Dec (`PLAN-CSV-2026-12-25.md`); served at `/csv/`. Open: the data repository, and what the root address shows. | you |
| C5 | Other backends (Postgres, SQLite, MongoDB, Redis, S3, Supabase, own JSON store) | you |
| C6 | Review screen: preselect by how good the match is, instead of always asking you to choose | you ("choose for now") |
| C7 | An expert who changes account keeps remarks and boards | you |
| C8 | Draw only the cards on screen, for the slow start on a slow phone | you |
| C9 | Remarks on the Consensus board for facts such as combine results | you |
| C10 | Replace the placeholder authors Dan and Ryan | end of proof of concept |

## Watch, no work

- A private board whose owner has no author record shows up for nobody, so no
  admin can claim it.

## Needs you

**Q3. The Scouting header does not fit an ordinary laptop.** At 1280 pixels it
is 188 pixels too wide, so `Undo` and `More` are reached only by scrolling the
bar sideways. `More` now holds Claim, Release and Rename, and an expert also has
"Maintain it" in the bar. Not new, measured by the Reviewer on 26 December.

- Yes, change it: something moves to a second line or into `More`; which is
  yours to choose.
- No: it stays, and the bar scrolls.
- Suggestion: move the tag filters to a line of their own.

**Q4. The full test run takes 12.6 minutes; your limit is 10.** Speeding up
single tests will not close the gap: a shared-build test spends its time seeding,
loading and signing in.

- Run only the layout, touch and menu tests a second time at phone size: saves
  about 2 minutes, gives about 10.5. The other flows are then only tested with a
  mouse at desktop size.
- Also replace the fixed waits in the shared-build tests: saves perhaps 1 more
  minute. Each one precedes a check that nothing happens and needs its own signal.
- Leave it: 15 minutes is the point at which you would call it borderline, if the
  Reviewer quoted you correctly ("10 is ok, 15 borderline, 20 too long").
- Suggestion: the first, then the second if it is still over.

## Open until going live is closer

- Whether `warroomsuite` becomes the live project. Your answer (25 Dec): not there yet.

## Done or answered since the first list

- Done: Free Agency late official chart, restarting your own draft, board folders
  per season, "Your picks" duplicate names, Free Agency width, Rename board
  button, position suggestions, roster and free agency viewer selector, admin-only
  season switch, `CLAUDE.md` update.
- Old session files keep asking about every name (your answer: no change).
- The older issue lists you pasted on 21 December are mapped item by item in the
  plan's "Where every open item goes"; I did not re-test each one.
