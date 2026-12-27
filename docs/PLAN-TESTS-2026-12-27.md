# Tests moved to where they belong (and under 15 minutes), version 2

## The user's words (27 Dec)

- "tests: hard limit of 15  minutes!  Slow tests = bad tests!"
- "u using the db or browser, where u should not?"
- To the Reviewer: "Unit tests first and wherever possible. Firebase Mock only in dedicated
  firebase adapter tests. No App involved. Browser tests only to test UI or end to end
  behaviour. Doable without loosing test coverage?" and "1 note, mark, keep firebase for now
  for this only." ("this" = the experts' UI, which needs a sign-in.)

## Goes to

- **U** unit test: everything that decides, on the memory adapter.
- **E** emulator: only `src/data` and the writing modules (`createStoredBoard`, `putEntries`,
  `putPlayers`, `putChart`, `holdBoard`, claim/release, `commitNow`), through repository and
  firebaseAdapter, in the right role, against the real rules.
- **C** browser on the CSV build.
- **X** stays: the screen is the subject and needs a signed-in person.
- **N** cannot move without losing an assertion. The user decides.

A browser test goes only when its replacement exists and has been seen failing on broken
behaviour.

**Every X test** is marked in the code with one line saying what would let it move:
**L** = a backend with a sign-in and no database (not built); **R** = unit tests that can draw
components, because the fault it guards sits in the drawing (not there today).

## tests/shared, all 105

| File: test | Checks | To |
|---|---|---|
| adminWrites: first sign-in | author record and name written | E |
| adminWrites: invite, admin, revoke, reinstate | Manage Experts and what it writes | X (L) |
| adminWrites: offline | nothing done, then or later | E (message: U) |
| adminWrites: lost answer | reported as what the database holds | U, adapter with a Firebase mock |
| boardSwitch: viewer sees experts' change | screen follows a pushed change | N |
| boardSwitch: first switch | no board in between | C |
| boardSwitch: fetched once, viewer | one read per visit | C, read trace in the layered store |
| boardSwitch: fetched once, expert | no second read after sign-in, a fault only the running app shows | X (L) |
| boardSwitch: taken out of sight | viewer's screen drops it, no alarm | N |
| boardSwitch: card rank at start | rank on the card | C |
| boardVisibility | a private board is offered nowhere | E (the query does not return it) |
| chartSelector | another's roster, read-only, until private | X (L) |
| claimAgain | claim offered once given up | X (L) |
| claimRevoked | removed expert's board claimable | X (L) |
| cleanSlateExpert | no clean slate for an expert | X (L) |
| exportRemarks: viewer | own notes, reads nobody's | C |
| exportRemarks: expert | notes of players not opened | U |
| leadRecords | pick, swap, undo, load, reset reach players | X (R) |
| liveCharts (2) | own chart follows another browser | X (L) |
| maintainers | only the maintainer edits | X (L) |
| officialBoards | rollover fills official FA, empties roster | U + E |
| officialChoice, viewer (2) | Official can be chosen | C |
| officialChoice, expert (2) | the same signed in | X (L) |
| officialUntouched, viewer (2) | looking makes no copy | C |
| officialUntouched, expert (2) | the same signed in | X (R) |
| offlineCard | no banner after reconnecting | U + E + C (files blocked, released) |
| offlineRead: started offline | fills in or says so | U + E + C |
| offlineRead: board opened while down | there once back | U + E + C |
| offlineRead: ordinary visit, viewer | no alarm | C |
| offlineRead: ordinary visit, expert | no alarm | X (L) |
| onlyLooking: viewer | changes nothing | C (fast/onlyLooking has it) |
| onlyLooking: expert | changes nothing | X (R) |
| openPage: keeps up with picks (2) | viewer's screen follows the lead | N |
| openPage: show moves, viewer | no picks copied | N |
| openPage: show moves, expert | no picks copied; the fault was the screen saving what it drew | X (R) |
| openPage: new season | no old picks | C |
| openPage: sign-in on open page | own season's draft | X (L) |
| ownDraft | follow, go own way, both kept | N |
| ownDraftEdges (2) | own picks and the lead's apart | X (L) |
| pickField | pick not typable by a non-lead | X (L) |
| privateBoards | owner sees it, others not | E |
| privateBoardsLive: made private | leaves open pages, comes back | N |
| privateBoardsLive: the other 3 | removed expert's; sign-in/out; own link | X (L) |
| privateWork | viewer's changes survive reload | C |
| revokedLead (2) | removed lead replaced; new one not called removed | X (L) |
| sameBars | both builds show the same bars and menus | N, see below |
| seasonResidency | app holds only the season's players | U + E |
| seasonTwoExperts | two experts, one season | U + E; one short X (L) for the dialog's "read-only / Work in" |
| sharedBackend: claim | ownership stored | E |
| sharedBackend: viewer | cannot write an orphaned board | E |
| sharedBackend: remark | stored under the writer | E |
| sharedBackend: sign-in | board appears without reload | X (L) |
| showIsAdmins: admin | button offered, also after signing in on the open page (where it was missing) | X (L) |
| showIsAdmins: expert | cannot take the show's season down | U + E |
| switcherStays | switcher does not jump | C (drops the look at the Firebase build) |
| tagsFresh | tag set elsewhere shows on reopening | N |
| twoLeadPages | no pick lost across two pages | X (R), shortened, see below |
| viewerSeason: 1, 2, 3, 4, 6, 8 | viewer's own seasons, merge, boards | C |
| viewerSeason: removed year | does not count | U |
| viewerSeason: started as visitor | expert still creates it | X (L) |
| visibilityStyle | gold for who can see | X (L) |
| whoMayEdit: viewer | own season, no show offer | C |
| whoMayEdit: claim first; unchecked access (2) | expert's screen | X (L) |
| blockedStorage: local, csv | opens with storage blocked | C, no seeding |
| blockedStorage: firebase | only login and database start differ | U with storage that throws |
| fullSession: viewer, csv | work comes back from a file | C |
| fullSession: viewer firebase, database blocked, shared to CSV (3) | the same; database gone = files blocked; a Firebase build's file as fixture | C |
| storageSwitch: 5 local/CSV | old files, failed read, two tabs | C, no seeding |
| storageSwitch: firebase | old file; the fixture is there | C |
| restore: own board; old app's file, expert (2) | the dialog: ticks, reasons | X (L); their writes E |
| restore: the other 11 | offered, ticked, called = U; written, refused = E | U + E |

Totals: C 32, U 4, E 7, U+E 14, U+E+C 3, X 36, N 9.

**sameBars** stays N: `layering.test.js` proves only that no code asks for the backend's name,
and five places change the screen by whether sign-in is possible (`canSignIn`).

**twoLeadPages** took 24-39 s in the part runs. Picks 3 to 12 become 3 to 5, the 12x slower
second page stays; only if it still fails with the old fault put back.

## The user decides

Eight N are one thing: a viewer's screen following live. CSV has no live data. Plus sameBars.

## Also outside the rule

`tests/unit/auth.test.js` and `sharedWritePath.test.js` mock Firebase and are not adapter
tests. After tests/shared.

## Still in from before

The 15-minute stop (built, `2a59d5b`); no seeding where nothing is read; the phone question
(84 tests, 361 test-seconds) stays with the user.

## Time (estimate, not measured)

About 960 test-seconds for the browser tests that replace these 105, 980 for local, phone and
CSV: 11 min at 3 workers plus 2 for builds, unit, rules. If measured over 14 min, next in this
order: one saved sign-in per worker; a fourth worker if memory allows; shorten the longest
tests, each named first; the phone question.

## The user's answers (27 Dec, relayed by the Reviewer: "1 ok / 2 no / 3 no atm")

sameBars stays; all nine N stay on the Firebase build, marked like X (L). The eight live-view
ones were answered "yes" before.

## Which tests run when (the user, 27 Dec, relayed)

Every change: unit; plus Firebase tests if adapter or rules are affected. App code changed: also
that the app opens and every tab shows: `tests/csv/visitor.spec.js`, "the folder is what a
visitor sees". UI changed: also the browser tests of the affected screens. Before a push:
everything once, under 15 minutes. Changes that cannot reach the app (documents, rules,
scripts): no browser tests.
