# Code review, 26 December

`firebase0.2` at `ecf2842`, by two reviewers who then tried to refute each
other's findings. Standards applied: patched over instead of fixed, KISS, and
the usual ones (single source of truth, no duplicated logic, errors surfaced,
dead code, tests that can fail).

## Summary

The app has no large amount of copied code (8 clones, 0.5 %). The problems are
elsewhere:

- **Errors were caught and dropped, or read by their wording.** That gave the
  three faults that could have hurt a show.
- **The same rule written twice and drifting apart**: the two chart views, the
  hard-coded `KC` beside the team setting.
- **Structure grown in layers and never taken away**: two write machines on top
  of each other, a storage contract no backend implements, page reloads used as
  state refresh.
- **Very large units**: a 535-line component function, a player card with a
  complexity of 108.

## Bugs found

| # | What happens | Status |
|---|---|---|
| 1 | A used-up database allowance ("Quota exceeded.") was taken for a full browser: the pick was refused and vanished | fixed `066b680` |
| 2 | Sync put every team's undrafted signings on your roster (372 signings, 26 yours); live since 25 December | fixed `59f4f05` |
| 3 | With full browser storage a visitor's changes showed as saved and were gone after a reload | fixed `8c3a8f3` |
| 4 | Any error, full storage included, blanked the whole app | fixed `1c836fe` |
| 5 | Another team than KC set in Settings: your picks are saved as KC and stop being yours | fixed `9c57564` |
| 6 | Deleting a row in free agency hides its players | fixed `9c57564` |
| 7 | UDFA counts a signing with no club as yours | fixed `9c57564` |
| 8 | A failed first load shows an empty draft that the next action would write over everybody's picks | fixed `c792827` |
| 9 | The picks column assumes 259 picks whatever the round sizes are | fixed `9c57564` |
| 10 | Two players of one name collide in the draft list and the UDFA panel | fixed `9c57564` |
| 11 | "Start Clean Slate" reloads the shipped season; its test asserts nothing | **needs you** (Q1) |

## Patched over, or more complicated than needed

| # | Where | What | Proper fix | Status |
|---|---|---|---|---|
| S1 | `repository.js`, `store.js`, `appStore.js` | two write machines, each with queue, refusals and a file on disk | the repository becomes a view over the store | needs you (Q2) |
| S2 | `useDraftState.js` | three copies of the picks kept in step by hand in seven places | derive them from one | needs you (Q2) |
| S3 | 9 places | `window.location.reload()` as state refresh; tick counters and 13 disabled lint rules | observable stores | needs you (Q2) |
| S4 | `RosterView`, `FreeAgencyView` | chart editing twice (cause of bug 6) | one hook; held back, the roster view is fragile | needs you (Q2) |
| S5 | `ScoutingControls`, `ScoutingView`, `PlayerInfoModal` | domain logic in views, a second board editor | move into modules and split | needs you (Q2) |
| S6 | 18 modules | one import cycle, with workarounds for it (a proxy, retyped constants) | `backend.js` stops importing auth | open; changes start-up order around sign-in, so it belongs in the plan of Q2 |
| S7 | `contract.js` | a contract no backend implements; 30 method probes against 7 capability checks | one shape, drop the delta fields | open; same, Q2 |
| S8 | `repository.js` | `commit` and `commitMany` are the same code twice | one calls the other | fixed `c440abf` |
| S9 | `seed-firestore.mjs`, `data/csv/compile.js` | the same files turned into data twice | the seeder uses the compiler | needs you (Q3) |
| S10 | `compile.js` | 290 lines in one function | split by section | fixed `b2ef88e` |
| S11 | five places | five CSV readers | one reader, `utils/csvFile.js` | fixed `0b002f9` |
| S12 | 9 places | the same download code | one helper | fixed `6e9d7cf` |

## Misleading or dead

| # | What | Status |
|---|---|---|
| D1 | The test workflow has never run on this branch, though it says every push runs it | fixed `56cbfb5` |
| D2 | Rules still allow writing two collections nothing uses | open; needs a rules deploy |
| D3 | Comments that are now false, 27 doc blocks describing nothing, references to files on one machine | fixed `96fba27`, `efae4d8`; `build-player-facts.mjs` still reads two files that exist only in your main checkout: commit them or delete the script |
| D4 | Unused exports, files, style classes (some classes are built at run time: check before deleting) | removed `3229f9d`, `0be1163`, `d3ce898` |
| D5 | About 250 lines for data older than anything live | needs you (Q4) |
| D6 | Live Sync is out of scope but still built in | needs you (Q5) |
| D7 | 58 fixed waits in tests: slow, and they fail under load | open; most precede a check that nothing happens. Test duration: Q4 in the follow-ups |

## Questions

**Q1. What should "Start Clean Slate" do?** Today it does the same as "Load
Current State". The user guide says it empties every stage.
- Make it work: an empty season with an empty consensus board, built by the
  seeder. About 2 hours.
- Remove the menu item: 15 minutes, and there is no way to start empty.
- Both reviewers suggest making it work.

**Q2. Shall the structural work (S1 to S5) get a plan of its own?** It touches
what carries the live draft, so it should not be done in passing.
- Yes: a plan, tests first, then one part at a time. More than a day.
- No: it stays; each new feature pays for it.
- Suggestion: yes, after you have gone live, starting with S2.

**Q3. Shall the setup script use the CSV compiler?** One way of reading files
instead of two, about 1,000 lines less.
- Yes: the next reseed of the live project goes through the new code.
- No: two readers kept equal by tests.
- Suggestion: yes, with the next reseed you want anyway.

**Q4. May data from before 22 December be ignored?** It is code for browsers
that used `master` or early test builds.
- Yes: about 250 lines and one dialog go; unsent work in such a browser is lost.
- No: it stays.
- Suggestion: yes, unless Dan or Ryan have work only in an old browser.

**Q5. Remove Live Sync?** About 150 lines in the most delicate hook.
- Yes: gone, and in the history if wanted again.
- No: it stays as a proof of concept.
- Suggestion: yes.

## Left as it is, on purpose

- The CSV compiler marks roster players with the build's team: the team is a
  browser setting, which a compiler cannot know.

## Not checked

The second half of `firestore.rules` line by line, performance on a phone, and
the appearance of the app beyond the headers.
