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
| A1 | Test run is over your limits (10 min in all, Playwright 5, unit 1) | 27 Dec, night branch, all green: 21.2 min in all, browser 19.7, builds with unit and rules 76 s. Browser tests add up to about 53 min over 3 workers, shared most of it; `viewerSeason.spec` alone 8. Five minutes needs tests dropped or split off (your call); the phone project is the cheapest, about 2 min. |
| A2 | Unreliable tests | Night branch: the database is new for the browser tests (the late timeouts are gone) and a refused wipe is tried again. `csvCompile` "the example folder" timed out once beside another run. Two browser tests need internet for Google fonts. |
| A3 | (night branch) Vulnerable packages | Safe updates, Vitest 5 and Firebase 13; no findings left in shipped packages. Not pushed. |
| A4 | (night branch) Stale documents | `ROADMAP.md` brought up to date. The open parts of `BUGS.md` and the coverage summary are still old pictures. |
| A5 | (fixed 26 Dec, a52dbb6) A lead's pick once did not register | The save of the render before the click wrote the old draft over the new pick. |
| A6 | (night branch) Reads per first visit | A Draft visit was 1,777 on the full data, the board fetched three times; now 1,121. Left: the closed player card still opens players, remarks, prospects, charts and setup at start, which the stages open themselves. |
| A7 | Phone test configuration | Answered 27 Dec: the phone project is part of the full run; 83 pass, 24 are desktop-only and skipped. |
| A8 | Local build wrote 7 records of its own after loading the snapshot | Noted 30 Sep, not re-checked. |
| A9 | (fixed, live 26 Dec, `2e964d6`) The shared build showed no page in a browser that blocks site data | Tested on all three builds. |
| A10 | (fixed, live 26 Dec) Where storage is blocked, the notice said it was full | |
| A11 | A page reload during sign-in in a test | Seen again 27 Dec in a full run: the page navigated during the test sign-in, and the app logged no reload of its own; in the same run another page came back signed out. 10 of 10 pass alone. Cause unknown. |
| A12 | (night branch) Unused holdovers file and its script removed | `CLAUDE.md` still names both. |
| A13 | (night branch) A refused write replaces a newer unanswered one of the same record in the saved queue (rare) | A reload at that moment forgets the newer edit. Older than the restructure. |
| A14 | (night branch) A signed-out viewer on the shared build got no live updates of the board on the draft page, and the first switch showed everybody unplaced | Fixed in `e6a8f5c`. Live on `/firebase2/` until it is pushed. |
| A15 | (night branch) "Start this season clean" | Not offered to an expert: it would empty database data that no file holds. An expert has no clean slate yet. |
| A16 | (fixed: no import loop left, measured 26 Dec over 168 files) Six files imported each other in a loop | Code review S6. |
| A17 | Tests still wait fixed times | Code review D7. Measured 27 Dec: they are a small share of the run, and the long ones test time-outs. Not worth it for speed. |
| A18 | Never reviewed: the second half of `firestore.rules` line by line, phone performance, the look beyond the headers. Complexity not re-measured since the restructure | From the code review of 26 Dec. |
| A19 | `scripts/build-player-facts.mjs` reads two files that exist only in the main checkout | Your answer (26 Dec): keep them local. |
| A20 | Oversized functions, measured 26 Dec: `createRepository` 710 lines, `ScoutingView` 413 lines and complexity 63, `ScoutingControls` complexity 69, the roster chart screen 361 lines; 15 functions over 150 lines | Named in the review summary, never fixed. |
| A21 | 12 lint rules switched off in the source (13 at the review) | Night branch: all read; one hid a fault ("Claim This Board" missing after another expert released it), fixed and its switch-off removed. 11 left, mostly hook dependency lists. |
| A22 | (night branch) A corrected player name never reaches Roster or Free Agency, for anybody | The charts show the name stored in the slot (`formatName.js`, `DepthChartGrid`). Found by the Reviewer. |
| A23 | (night branch) `--gold` is used and never defined: the chosen board or chart name, its underline and the line under the top bar are not gold | Found 26 Dec writing `PLAN-STYLES`. Decide together with that plan: gold there would make the owner choice yellow. |
| A24 | (night branch) The maintainer line above the official bar on Roster and Free Agency sits flush against the left edge of the window | Seen in a screenshot, 26 Dec. |
| A25 | A Full Session file does not restore a signed-out viewer's chart in another browser on Firebase or CSV: their work is filed under an identity the file does not carry | Found 26 Dec testing export and import. In the same browser it works. |
| A26 | (night branch) New storage: if a start fails to store an earlier page's note, "Try again" then works and the person deletes one of those records, the next start brings it back | Rare. Drop those notes once a later send succeeds. Found by the Reviewer in `b24deb9`. |
| A27 | (night branch) The player card pages through every season's boards, without the year: after rolling over, six where the season has three | The user, 26 Dec. Choice asked: this season only, or also older boards that ranked him, labelled with the year. |
| A28 | (night branch, and alone on `import-fix`) A made-up session file could write to the database with the importer's rights | **Live.** A file never brings unsent writes now. Possible later: take only writes on the importer's own chart, boards and remarks, so an expert keeps the rescue. |
| A29 | CSV exports do not guard against spreadsheet formulas | A name starting with `=` is a formula in Excel. Audit of 27 Dec. |
| A30 | Rules: any expert may remove any season but the show's; "the last one out" is only checked by the app | Also a stale comment (who may revoke) and `author_names`' `delete: false`, which restricts nothing. Audit of 27 Dec. Rules changes need your go. |
| A31 | Small faults from the audit of 27 Dec | One Escape closes the clean-slate question and the Backup dialog behind it; a clean slate that fails says nothing; a paused folder copy hides the "Not backed up" line; after sign-out an expert's unsent writes keep the marker on "retrying"; the tab icon is a 404 on `/firebase2/`. |
| A32 | A made-up `owner` in a session file still gets the file's own-work part taken for an expert | Nothing is sent by it, but it lies over the database on their screen, and their next edit or "Make official" publishes what is shown. Their own-work part holds private picks and whatever they did before signing in, so dropping it loses that too. |
| A34 | Rules: any expert can create a board nobody holds under another expert's name | `ownershipWouldBeSafe` checks the holder, not the author. The admin restore relies on it, so "only an admin restores others' boards" is the app's doing. Close at the next rules change. |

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
| C1 | Replace `localStorage`: IndexedDB with backup and persistence live on `/firebase2/` and `/csv/` since 26 Dec. Size handling removed, folder backup and installable app: built on the night branch. Local users start fresh only with the merge into `master` (B2a). | your pick |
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
