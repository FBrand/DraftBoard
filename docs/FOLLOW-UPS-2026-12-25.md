# Everything still to do

Sources: all your December messages (266, including the pasted issue lists),
`BUGS.md`, `ROADMAP.md`, `PLAN-2026-12-22.md`, `REBUILD-PLAN.md` and the coverage
table. The plan is built except the relay (K), the reading half of publishing
(O) and I5. Nothing below is started unless its row says so, and listing it is not approval.

## Now

| # | What |
|---|---|
| N3 | No sign-in means everybody is a viewer (`PLAN-NOLOGIN-2026-12-26.md`): live since 26 Dec (`90e7044`), includes season rollover on the CSV build. |
| N4 | (live 26 Dec, `e684e60`) The switcher stays put when viewing another roster or free agency. |
| N5 | (live 26 Dec, `e684e60`) Who can see something is gold, whose it is stays white. |
| N6 | A new season gets its official free agency (from the last official roster) and roster (empty): live 26 Dec (`9fa3a86`). Existing seasons get nothing afterwards. |
| N1 | (done 25 Dec) `firebase0.2` pushed up to `de1c075` and deployed. |
| N2 | (explained 26 Dec, no fault) "Can only select my own roster while maintaining official": the 2027 official roster has never been published, and "Official" is offered only once something is. The show's 2026 season has both official charts. To get it: claim the 2027 official roster and press `Make official`. |

## A. Ready on your go, nothing to decide

| # | What | Detail |
|---|---|---|
| A1 | Test run is over your limits (10 min in all, Playwright 5, unit 1) | 26 Dec, quiet machine: 12.6 min in all, browser 11.1, unit 58 s beside the builds. With other work beside it: up to 16 min, and unit and database tests time out. |
| A2 | Unreliable tests | One database test (more than one batch) failed once; two browser tests need internet for Google fonts; `openPage` (viewer follows the lead) has failed twice; two private-board tests timed out under load. The shared tests left their pages open until 25 Dec (fixed). The two-page lead test failed under load only; its picks arrive late, not never, and its limit is now 90 s. On 26 Dec eight rules tests timed out beside the other parts of a full run; alone 189 of 189 passed. |
| A3 | Vulnerable packages on `firebase0.2` | 48 reported: 4 critical, 19 high. Without development packages: 1 critical, 5 high, all under `firebase`; the critical one belongs to a part the app does not import. The built bundle was not inspected. Separate, tested commit, as you asked. Clearing `vitest` needs a major upgrade. |
| A4 | Stale documents | `ROADMAP.md` still lists rollover, duplicate merging and the draft board following the store as not started. The open parts of `BUGS.md` and the coverage summary are old pictures. |
| A5 | (fixed 26 Dec, a52dbb6) A lead's pick once did not register | The save of the render before the click wrote the old draft over the new pick. |
| A6 | Reads per first visit | About 1,770 on the seed data. Not re-measured against what the app loads now. |
| A7 | Phone test configuration | Most specs failed under `playwright.phone.config.js` for mechanical reasons. Not re-run since September. |
| A8 | Local build wrote 7 records of its own after loading the snapshot | Noted 30 Sep, not re-checked. |
| A9 | (fixed, live 26 Dec, `2e964d6`) The shared build showed no page in a browser that blocks site data | Tested on all three builds. |
| A10 | (fixed, live 26 Dec) Where storage is blocked, the notice said it was full | |
| A11 | A page reload during sign-in, seen twice in a test, not reproduced in about 100 repeats | Probably `App.jsx` reloading for another season; a trace there now says which two seasons. |
| A12 | `seed-data/roster_2025_end.csv` and the script that builds it feed nothing since the setup script reads `data-example/` | Delete both, or keep for next season. |
| A13 | A refused write replaces a newer unanswered one of the same record in the saved queue (rare) | A reload at that moment forgets the newer edit. Older than the restructure. |
| A14 | The first board switch after a page load shows every player unplaced for about 0.1 s | Seen by the Reviewer on the shared build; cause not found. Before the restructure the page reloaded there. |
| A15 | "Start Clean Slate" is removed from the menu (26 Dec) | To be rebuilt for several users and several seasons. |
| A16 | (fixed: no import loop left, measured 26 Dec over 168 files) Six files imported each other in a loop | Code review S6. |
| A17 | Tests still wait fixed times | Code review D7. Slow, and they fail under load. |
| A18 | Never reviewed: the second half of `firestore.rules` line by line, phone performance, the look beyond the headers. Complexity not re-measured since the restructure | From the code review of 26 Dec. |
| A19 | `scripts/build-player-facts.mjs` reads two files that exist only in the main checkout | Your answer (26 Dec): keep them local. |
| A20 | Oversized functions, measured 26 Dec: `createRepository` 710 lines, `ScoutingView` 413 lines and complexity 63, `ScoutingControls` complexity 69, the roster chart screen 361 lines; 15 functions over 150 lines | Named in the review summary, never fixed. |
| A21 | 12 lint rules switched off in the source (13 at the review) | Part of review S3, which was reported done. Mostly hook dependency lists. |
| A22 | A corrected player name never reaches Roster or Free Agency, for anybody | The charts show the name stored in the slot (`formatName.js`, `DepthChartGrid`). Found by the Reviewer. |
| A23 | `--gold` is used and never defined: the chosen board or chart name, its underline and the line under the top bar are not gold | Found 26 Dec writing `PLAN-STYLES`. Decide together with that plan: gold there would make the owner choice yellow. |
| A24 | The maintainer line above the official bar on Roster and Free Agency sits flush against the left edge of the window | Seen in a screenshot, 26 Dec. |
| A25 | A Full Session file does not restore a signed-out viewer's chart in another browser on Firebase or CSV: their work is filed under an identity the file does not carry | Found 26 Dec testing export and import. In the same browser it works. |
| A26 | New storage: if a start fails to store an earlier page's note, "Try again" then works and the person deletes one of those records, the next start brings it back | Rare. Drop those notes once a later send succeeds. Found by the Reviewer in `b24deb9`. |
| A27 | The player card pages through every season's boards, without the year: after rolling over, six where the season has three | The user, 26 Dec. Choice asked: this season only, or also older boards that ranked him, labelled with the year. |

## B. Going live

| # | What |
|---|---|
| B1 | You test `/firebase2/`. |
| B2a | Before that merge: the root address still runs master's old local version, and its users start fresh with the new storage. Tell them to export first, and check once that a file from master's version imports. |
| B2 | Merge `firebase0.2` into `master` (your go). It brings the newer packages, so `master` needs no update of its own. |
| B3 | Protect `/firebase2/` in `master`'s deploy. You said later (23 Dec); after the merge it may not matter. |
| B4 | Revoke the GitHub token given on 24 December. It lasts 30 days and is in this session's log. |
| B5 | Decide whether `warroomsuite` becomes the live project. |

## C. Later

| # | What | Waits for |
|---|---|---|
| C1 | Replace `localStorage`: IndexedDB live on `/firebase2/` and `/csv/` since 26 Dec (steps b and c of `PLAN-STORAGE`). Local users start fresh only with the merge into `master` (B2a). Next: d persistence shown and backup download, including A25; e remove size handling; f folder backup; g installable app. | |
| C2 | Then: discard cached remarks (I5), show storage in use, and the limit of three to five seasons per browser. Keeping unsaved changes when storage is full is done, the same on all builds. | C1 |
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

- `CLAUDE.md` has outdated lines (restructure and Live Sync). Replacement text
  was sent to you in the chat on 26 December; it is yours to apply or approve.

## Open until going live is closer

- Whether `warroomsuite` becomes the live project. Your answer (25 Dec): not there yet.

## Done or answered since the first list

- 26 Dec: rules deployed without `prospects` and `prospect_edits`; the order within
  tiers on Dan's and Ryan's live boards rewritten to the files' order (348 values).

- 26 Dec: Live Sync removed (copy kept outside the repo); browser data from
  before 22 December is ignored; a full row gives a player any free compatible
  slot; the `SPEC.md` and `CLAUDE.md` sentence about the file backend is in.
- 26 Dec: the Scouting header stays as it is for now (deferred); no phone-size
  subset of the test run.
- Done: Free Agency late official chart, restarting your own draft, board folders
  per season, "Your picks" duplicate names, Free Agency width, Rename board
  button, position suggestions, roster and free agency viewer selector, admin-only
  season switch, `CLAUDE.md` update.
- Old session files keep asking about every name (your answer: no change).
- The older issue lists you pasted on 21 December are mapped item by item in the
  plan's "Where every open item goes"; I did not re-test each one.
