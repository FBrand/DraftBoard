# Everything still to do

Sources: all your December messages (266, including the pasted issue lists),
`BUGS.md`, `ROADMAP.md`, `PLAN-2026-12-22.md`, `REBUILD-PLAN.md` and the coverage
table. The plan is built except the relay (K), the reading half of publishing
(O) and I5. Nothing below is started, and listing it is not approval.

## Now

| # | What |
|---|---|
| N1 | Push the commits on `firebase0.2` that are not yet served, once the full test run is in. No rules change in them. |
| N2 | You retry "can't select official roster" on the pushed version. Not reproduced so far. |

## A. Ready on your go, nothing to decide

| # | What | Detail |
|---|---|---|
| A1 | Test run is over your limits (10 min in all, Playwright 5, unit 1) | Unit 15 s. Full run 6.9 min at best, browser part 6.5; 12.8 min when the machine swaps. |
| A2 | Unreliable tests | One database test (more than one batch) failed once; two browser tests need internet for Google fonts; `openPage` (viewer follows the lead) has failed twice; two private-board tests timed out under load. |
| A3 | Vulnerable packages on `firebase0.2` | 48 reported: 4 critical, 19 high. Without development packages: 1 critical, 5 high, all under `firebase`; the critical one belongs to a part the app does not import. The built bundle was not inspected. Separate, tested commit, as you asked. Clearing `vitest` needs a major upgrade. |
| A4 | Stale documents | `ROADMAP.md` still lists rollover, duplicate merging and the draft board following the store as not started. The open parts of `BUGS.md` and the coverage summary are old pictures. |
| A5 | A lead's pick once did not register (own draft) | Seen by the Reviewer, unexplained. |
| A6 | Reads per first visit | About 1,770 on the seed data. Not re-measured against what the app loads now. |
| A7 | Phone test configuration | Most specs failed under `playwright.phone.config.js` for mechanical reasons. Not re-run since September. |
| A8 | Local build wrote 7 records of its own after loading the snapshot | Noted 30 Sep, not re-checked. |

## B. Going live

| # | What |
|---|---|
| B1 | You test `/firebase2/`. |
| B2 | Merge `firebase0.2` into `master` (your go). It brings the newer packages, so `master` needs no update of its own. |
| B3 | Protect `/firebase2/` in `master`'s deploy. You said later (23 Dec); after the merge it may not matter. |
| B4 | Revoke the GitHub token given on 24 December. It lasts 30 days and is in this session's log. |
| B5 | The two questions under "Needs you". |

## C. Later

| # | What | Waits for |
|---|---|---|
| C1 | Replace `localStorage` (IndexedDB or other) | you |
| C2 | Then: discard cached remarks (I5), show storage in use, keep unsaved changes when storage is full, and the limit of three to five seasons per browser | C1 |
| C3 | Relay and snapshot host (K, and the reading half of O) | Q1 |
| C4 | Local version from CSV files: no database, no writebacks | the shared version working without bugs |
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

**Q1. Does the relay have to be there before you go live?**
Every first visit reads the data from Firestore: about 1,770 documents on the
seed data, against 50,000 free reads a day, so roughly 28 first visits a day.

- Yes: going live waits for the relay, and a host for it has to be picked.
- No: merge as it is. Past the free limit, reads fail until the next day unless
  billing is on.
- Checked: the figure comes from a test, not from the running app (A6).
- Suggestion: measure first (A6), then decide.

**Q2. Is `warroomsuite` the live project after going live?**
It is your test instance: it holds test entries, and its service-account key lies
in the repo folder (not committed).

- Yes: wipe and reseed once before going live, which deletes everything experts
  have entered by then, and take the key out of the folder.
- No: a new project needs sign-in domains, its configuration in GitHub, the rules
  and a seed run.
- Suggestion: yes.

## Done or answered since the first list

- Done: Free Agency late official chart, restarting your own draft, board folders
  per season, "Your picks" duplicate names, Free Agency width, Rename board
  button, position suggestions, roster and free agency viewer selector, admin-only
  season switch, `CLAUDE.md` update.
- Old session files keep asking about every name (your answer: no change).
- The older issue lists you pasted on 21 December are mapped item by item in the
  plan's "Where every open item goes"; I did not re-test each one.
