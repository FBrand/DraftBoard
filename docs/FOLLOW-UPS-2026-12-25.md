# Follow-ups outside the plan

Things raised in conversation, in `BUGS.md` or in review that
`PLAN-2026-12-22.md` does not list. Each was checked against the code or the
plan on 25 December unless it says otherwise.

## Can be done without a decision

| # | What | From | Size |
|---|---|---|---|
| U1 | (done 25 Dec) Free Agency can stay empty until a reload when the official chart arrives late. A tested patch exists. | Review, 25 Dec | small, first |
| U2 | (done 25 Dec: both, reopen or start again) Start your own draft again from the live one. "Draft on your own" always reopens your old one. | you, 29 Sep | small |
| U3 | (25 Dec: after the browser-storage replacement) Show in the app how much browser storage is in use. | you, 16 Sep | small |
| U4 | (done 25 Dec) The seed reads three rankings files by fixed names. Read them from a folder per season instead. | you, 28 Sep | small |
| U5 | (25 Dec: later) Let an expert who changes account keep their remarks and boards (old ids listed on the author). | you, 21 Sep | medium |
| U6 | (done 25 Dec) "Your picks" keys its cards by name, so two picks with one name collide. | seen 25 Dec | small |
| U7 | (done 25 Dec) Free Agency at 1600px: the depth grid is slightly wider than its column. Not re-measured. | `BUGS.md` F1 | small |
| U8 | One database test (writing more than one batch) failed once and passed on rerun. | test run, 25 Dec | small |
| U9 | Two browser tests fail without internet access, because the fonts load from Google. | test runs | small |
| U10 | A private board whose owner has no author record shows up for nobody, so no admin can claim it. The app cannot query for it. | Review, 25 Dec | note only |
| U11 | (done 25 Dec: button added) Scouting has a "Rename board" dialog that no button opens. Remove it, or add the button (only for a board you may change). | seen 25 Dec | small |
| U12 | (done 25 Dec: suggestions; SPEC §4 reworded as approved) SPEC §4: Add Players should offer a dropdown of depth-chart positions beside the free text, and hold the form open on a position that matches none. Only the free text exists, and no plan phase covers it. | coverage table, 25 Dec | small |
| U13 | One browser test (`openPage`, a viewer following the lead) failed once: the page reloaded while the test was signing in. Passed three times after. | test run, 25 Dec | watch |
| U14 | "Can't select official roster." Not reproduced: choosing Official works in tests on roster and free agency. The drop-downs moved to the left; to be tried again after the next push. | you, 25 Dec | open |

## Needs you

| # | What | Suggestion |
|---|---|---|
| D4 | GitHub reports vulnerable packages on `master`. Update them there? | yes, when `master` is next touched |
| D7 | The GitHub token given on 24 December lasts 30 days and is in this session's log. Revoke it when the work is done. | revoke |

## Answered

| # | Question | Your answer (25 Dec) |
|---|---|---|
| D2 | Take players from an old session file without asking when the name is unambiguous? | No, keep asking. |
| D3 | May `CLAUDE.md` be updated? | Yes. Done. |
| D5 | Drop plan item I5, discarding cached remarks? | Decide again after looking at replacements for browser storage. |
| D6 | May any expert move the show's season? | Admin only. Done; SPEC §5 changed. |
| D8 | Build a screen that shows other people's rosters, or drop the visibility setting? | Build it, for roster and free agency. Done. |

D1 (deleting old roster copies) is not a question any more: review withdrew it,
since nobody has checked that such copies exist. Nothing is built for it.

## Parked

Recorded so they are not lost. No work until you ask.

- Look at replacements for browser storage (`localStorage`); then decide plan I5
  again.
- The local version that reads CSV files and keeps no database, once the shared
  one works.
- Other backends (MongoDB, Postgres, SQLite and others) behind the adapter.
- Remarks on the Consensus board for plain facts such as combine results.
