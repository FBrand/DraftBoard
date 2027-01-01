# Everything still to do

Sources: all your December messages (266, including the pasted issue lists),
`BUGS.md`, `ROADMAP.md`, `PLAN-2026-12-22.md`, `REBUILD-PLAN.md` and the coverage
table. The plan is built except the relay (K), the reading half of publishing
(O) and I5. Nothing below is started unless its row says so, and listing it is not approval.

## Now

28 Dec: `firebase0.2-upstream` is the working branch, `firebase0.2` the preview. The night branch is
deleted (`7c052c6`); what it alone held is the night notes, the folder backup and A15, all left out.
Merged and deployed 28 Dec: `d976127` (PR 12). The live rules are `1cb3ec5`.
Cleanups and known faults now: `PLAN-CLEANUP-2026-12-28.md`.

| # | What |
|---|---|
| N3 | No sign-in means everybody is a viewer (`PLAN-NOLOGIN-2026-12-26.md`): live since 26 Dec (`90e7044`), includes season rollover on the CSV build. |
| N4 | (live 26 Dec, `e684e60`) The switcher stays put when viewing another roster or free agency. |
| N5 | (live 26 Dec, `e684e60`) Who can see something is gold, whose it is stays white. |
| N6 | A new season gets its official free agency (from the last official roster) and roster (empty): live 26 Dec (`9fa3a86`). Existing seasons get nothing afterwards. |
| N1 | (done 25 Dec) `firebase0.2` pushed up to `de1c075` and deployed. |
| N2 | (explained 26 Dec, no fault) "Can only select my own roster while maintaining official": the 2027 official roster has never been published, and "Official" is offered only once something is. The show's 2026 season has both official charts. To get it: claim the 2027 official roster and press `Make official`. |

### Open after the expert store (28 Dec, `PLAN-EXPERT-STORE-2026-12-28.md`, built, on upstream)

| # | What |
|---|---|
| X1 | (done 28 Dec) Rules `1cb3ec5` deployed and read back. |
| X2 | (done 28 Dec) `d976127` merged into `firebase0.2` (PR 12). |
| X3 | Your permission, SPEC §6: "Nobody else's draft or undrafted signings are shared. An expert's are kept in the database, where only that expert reads them; a viewer's stay in the browser." With it "yours is shown to nobody else" and "From then on your picks stay on your machine". |
| X4 | Your permission, SPEC players: "Unranked players are listed in Scouting only." |
| X5 | (answered) An admin sets the app's team; it only starts an expert's own. |
| X6 | `CLAUDE.md` still says `CenterBoard` gives unranked players a `UR` row; yours to edit. |
| X7 | (built 28 Dec) Board copies, viewers change only their own boards, and the dropped Add Players remarks: `PLAN-BOARD-COPY-2026-12-28.md`. |
| X8 | Unranked players are hidden on the UDFA tab too, not only the Draft. Say if UDFA should list them. |
| X9 | Your permission, SPEC §6: "A viewer changes only boards made in their browser; to change another, they copy it." SPEC §11: strike the line about an expert changing a board a viewer has altered. |
| X10 | (done 28 Dec) A board record was put together in four places | `boardRecord` in `boardRegistry` builds it now. The CSV compiler keeps its own, as it builds from the files under `data/csv`. |
| X12 | (built 28 Dec) Delete this board, Reset Season and a reset on each stage: `PLAN-RESET-2026-12-28.md`. "Discard my changes…" kept, as you said. |

## A. Ready on your go, nothing to decide

| # | What | Detail |
|---|---|---|
| A1 | Test run is over your limits (10 min in all, Playwright 5, unit 1) | 27 Dec: about 27 min in all while other work ran beside it. Desktop and phone alone 7.6 min. Five minutes needs tests dropped or split off (your call). User, 27 Dec: speed the tests up with no loss. |
| A2 | Unreliable tests | Done 27 Dec: the database is new for the browser tests (the late timeouts are gone) and a refused wipe is tried again. `csvCompile` "the example folder" timed out once beside another run. Two browser tests need internet for Google fonts. |
| A3 | (done, live) Vulnerable packages | Safe updates, Vitest 5 and Firebase 13; no findings left in shipped packages. Not pushed. |
| A4 | (done, live) Stale documents | `ROADMAP.md` brought up to date. The open parts of `BUGS.md` and the coverage summary are still old pictures. |
| A5 | (fixed 26 Dec, a52dbb6) A lead's pick once did not register | The save of the render before the click wrote the old draft over the new pick. |
| A6 | (done, live) Reads per first visit | A Draft visit was 1,777 on the full data, the board fetched three times; now 1,121. Left: the closed player card still opens players, remarks, prospects, charts and setup at start, which the stages open themselves. |
| A7 | Phone test configuration | Answered 27 Dec: the phone project is part of the full run; 83 pass, 24 are desktop-only and skipped. |
| A8 | (done 27 Dec) Local build wrote records of its own at first start | The local build is gone; the CSV build keeps nothing until something is changed (tested). |
| A9 | (fixed, live 26 Dec, `2e964d6`) The shared build showed no page in a browser that blocks site data | Tested on all three builds. |
| A10 | (fixed, live 26 Dec) Where storage is blocked, the notice said it was full | |
| A11 | A page reload during sign-in in a test | Seen again 27 Dec in a full run: the page navigated during the test sign-in, and the app logged no reload of its own; in the same run another page came back signed out. 10 of 10 pass alone. Cause unknown. 28 Dec: the one reload that logged nothing (work moved under a signed-in name) logs now; not proven to be the cause. |
| A12 | (done, live) Unused holdovers file and its script removed | `CLAUDE.md` still names both. |
| A13 | (done, live) A refused write replaces a newer unanswered one of the same record in the saved queue (rare) | A reload at that moment forgets the newer edit. Older than the restructure. |
| A14 | (done, live) A signed-out viewer on the shared build got no live updates of the board on the draft page, and the first switch showed everybody unplaced | Fixed in `e6a8f5c`. Live on `/firebase2/` until it is pushed. |
| A15 | (left out 28 Dec) "Start this season clean" | For signed-out people. An expert has none: it would empty database data that no file holds. |
| A16 | (fixed: no import loop left, measured 26 Dec over 168 files) Six files imported each other in a loop | Code review S6. |
| A17 | Tests still wait fixed times | Code review D7. Measured 27 Dec: they are a small share of the run, and the long ones test time-outs. Not worth it for speed. |
| A18 | Never reviewed: the look beyond the headers (`firestore.rules` read line by line by the Reviewer, phone performance measured, functions re-measured: all 28 Dec, see `PLAN-CLEANUP-2026-12-28.md`) | From the code review of 26 Dec. |
| A19 | `scripts/build-player-facts.mjs` reads two files that exist only in the main checkout | Your answer (26 Dec): keep them local. |
| A20 | Oversized functions, measured 26 Dec: `createRepository` 710 lines, `ScoutingView` 413 lines and complexity 63, `ScoutingControls` complexity 69, the roster chart screen 361 lines; 15 functions over 150 lines | Named in the review summary, never fixed. |
| A21 | 12 lint rules switched off in the source (13 at the review) | Done 27 Dec: all read; one hid a fault ("Claim This Board" missing after another expert released it), fixed and its switch-off removed. 11 left, mostly hook dependency lists. |
| A22 | (done, live) A corrected player name never reaches Roster or Free Agency, for anybody | The charts show the name stored in the slot (`formatName.js`, `DepthChartGrid`). Found by the Reviewer. |
| A23 | (done, live) `--gold` is used and never defined: the chosen board or chart name, its underline and the line under the top bar are not gold | Found 26 Dec writing `PLAN-STYLES`. Decide together with that plan: gold there would make the owner choice yellow. |
| A24 | (done, live) The maintainer line above the official bar on Roster and Free Agency sits flush against the left edge of the window | Seen in a screenshot, 26 Dec. |
| A25 | (done, live) A backup restores a signed-out person's work in another browser | Tested: a fresh browser, the other build, and with database and login blocked. |
| A26 | (done, live) New storage: if a start fails to store an earlier page's note, "Try again" then works and the person deletes one of those records, the next start brings it back | Rare. Drop those notes once a later send succeeds. Found by the Reviewer in `b24deb9`. |
| A27 | (done, live) The player card pages through every season's boards, without the year: after rolling over, six where the season has three | The user, 26 Dec. Choice asked: this season only, or also older boards that ranked him, labelled with the year. |
| A28 | (fixed, live 27 Dec, `b9d73a3`) A made-up session file could write to the database with the importer's rights | A file never brings unsent writes now. The display part was A32. Possible later: take only writes on the importer's own chart, boards and remarks, so an expert keeps the rescue. |
| A29 | ~~CSV exports do not guard against spreadsheet formulas~~ | Fixed 28 Dec on upstream. |
| A30 | (fixed, live 28 Dec: rules step 3) Rules: any expert may remove any season but the show's; "the last one out" is only checked by the app | Also a stale comment (who may revoke) and `author_names`' `delete: false`, which restricts nothing. Audit of 27 Dec. Rules changes need your go. User asked about counting experts (27 Dec). Possible: a map of uids on the season record, each expert changes only their own key, hiding only if no other key. Conditions (Reviewer): every season write merges (startSeason, scrapSeason, restore); key and authors.w in one write; no map means only an admin hides; create holds only the creator; an admin removes deactivated experts; a season just hidden is handled on joining. Not built. |
| A31 | ~~Small faults from the audit of 27 Dec~~ | Closed 28 Dec: the sign-out marker is fixed with A40, the tab icon already answered, the rest went with the clean slate and the folder backup. |
| A32 | (fixed, live on `/firebase2/` 29 Dec) A made-up `owner` in a session file | A version 1 file was believed about its owner, so its work lay over an expert's screen. An expert takes only the settings from such a file now, and is told so. An expert's rescue of their own old file goes with it. A file of the old app is restored through the list as before. |
| A33 | (done, live) No local backend; the session file is a backup with the database data | Plan `PLAN-BACKUP-2026-12-27.md`. Visitor restore, `master` files, expert and admin restore. Not pushed. |
| A34 | Any expert can create a board nobody holds under another expert's name | Not a fault (user, 27 Dec: "Experts may create boards for others."). |
| A35 | (done, live) A file from the old app imports for an expert or admin too | Through the restore list; their changes to the shared board unticked. Tested with a file a `master` build exported. |
| A36 | (done, live) The second matcher in the `master` file import is deleted (user, 27 Dec) | The one matcher, a perfect match only. In the test file 111 players are not certain: what concerns them, both charts among it, is left out and named. Missing: the list to choose them, and whether a field the old file lacks counts against a match. |
| A37 | Corrections made to players in the old app are not carried over | The old app rewrites player records itself, so they cannot be told apart. |
| A38 | (done 28 Dec) `@vitejs/plugin-react` is loaded for the dev server only | All three builds came out byte for byte the same; the dev server still swaps a changed component. |
| A44 | An unconfirmed change is sent again after a reload, also over a newer one made on another device | Rare: an expert's first copy of the team is still unacknowledged when the page closes, they change the team on another device, and the first device sends the old one over it when opened again. They can set it again. Found 29 Dec through the `leadTeam` test, which waits for it now. |
| A45 | (fixed, live on `/firebase2/` 29 Dec) Roster and Free Agency could be edited in an old season | Both are read-only there now. Found by you. |
| A46 | (fixed 30 Dec) "Make official" was offered to a maintainer in a season the show has left | Not offered there now. |
| A47 | (fixed, live on `/firebase2/` 29 Dec) "Reset Draft" or "Load Picks" could be silently undone by a change arriving at the same moment | Found by the Reviewer. |
| A48 | Answered 31 Dec: an untouched roster is to be a stored copy (`PLAN-STORED-COPY-2026-12-31.md`); not built | Open: Free Agency and viewers the same? SPEC wording needs your permission. |
| A49 | (done, live 29 Dec) "Start yours again from here" is "Continue official Draft as private"; "Release lead" is "Stop running official Draft" | |
| A51 | (built, live 29 Dec) The new help: a tab per phase, "Help" at the bottom of each More menu (`PLAN-HELP-2026-12-29.md`) | `CLAUDE.md` still says GitHub renders the guide; the blocks show as text there. Yours to edit. |
| A50 | `SPEC.md` lines 343-345 say an untouched roster is shown "read-only"; it is editable | New wording needs your permission, with X3, X4 and X9. |
| A52 | Waits for you: "Take official" and "Fill gaps from official" (Roster, Free Agency) cannot be undone and do not say so; SPEC §9 has Undo in every stage | Found while planning the go-live fixes (`PLAN-GOLIVE-C-2026-12-30.md`); not among the ordered findings. |
| A53 | Declined by you, 31 Dec: go-live plans A (findings 1, 7), C (3, 6) and G (12, 14 to 20). The faults remain in the app. | Plans kept as `PLAN-GOLIVE-A`, `C`, `G`; not to be built. |
| A54 | Go-live build (your condition, 31 Dec): B, F, the duplicate-pick check, E, the replanned patches, two restore fixes, the de-duplication and the saved-file fix are signed and pushed to `firebase0.2-upstream` (`73bafed`, GitHub green, 1 Jan). Only D is not built (your "not now"). | Before your "merge": the Reviewer's go-live run without a new failure. Open: the stored roster copy (viewers question), restoring line-up and column order from a backup (your answer). |
| A55 | Older fault: a waiting change sent into a database that has lost the record leaves only the changed fields there, and restore then does not offer the whole record from the file. Read from code, not run. | Needs your decision; no plan yet. |
| A56 | Older fault: between signing in and the reload that follows, a drag on Roster or Free Agency can write the old season's whole chart over your own chart of the new one. Found from code by the Reviewer, who measures it and reports to you. | Nothing changed. |

## B. Going live

| # | What |
|---|---|
| B1 | (done 28 Dec) You tested `/firebase2/`: sign-in works. |
| B2a | Before that merge: the root address still runs master's old local version, and its users start fresh with the new storage. Tell them to export first, and check once that a file from master's version imports. |
| B2 | Merge `firebase0.2` into `master` (your go). It brings the newer packages, so `master` needs no update of its own. |
| B3 | Protect `/firebase2/` in `master`'s deploy. You said later (23 Dec); after the merge it may not matter. |
| B4 | Revoke the GitHub token given on 24 December. It lasts 30 days and is in this session's log. |
| B5 | Decide whether `warroomsuite` becomes the live project. |

## C. Later

| # | What | Waits for |
|---|---|---|
| C1 | Replace `localStorage`: IndexedDB with backup and persistence live on `/firebase2/` and `/csv/` since 26 Dec. Size handling removed, installable app: live; folder backup: left out 28 Dec. Local users start fresh only with the merge into `master` (B2a). | your pick |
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
| A39 | ~~A click while following locked the card for 1.2 s~~ | Fixed 28 Dec: held only when a pick was made. |
| A40 | ~~Unsent and refused changes belong to no person~~ | Fixed 28 Dec: only their author sees or sends them; signing out with some asks first. |
| A41 | ~~One frame between boards on the first switch~~ | Fixed 28 Dec: the tags followed the address before the cards did. |
| A42 | ~~A Back right after the page appeared was lost~~ | Fixed 28 Dec: the address was read at drawing and listened to only afterwards. Showed as `core.spec.js` "the stage is in the URL" going red on phone. |
| A43 | ~~Your own remarks hidden on a card you can only read~~ | Fixed 28 Dec. |
