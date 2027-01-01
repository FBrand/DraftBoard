# Duplicated code in the go-live work

**Plan only.** The user to the Reviewer, 1 Jan: "proper fixing, not patching over? no duplicated code?
no new bugs in the code, you can see?" No behaviour changes; every existing test stays as it is and
green. Built after the Reviewer has signed.

| # | Copy | Becomes |
|---|---|---|
| 1 | `useDraftState`: the board's players are loaded in the start and again in `refreshPool` | one function that returns the pool, called by both |
| 2 | `RightPanel`: the `PlayerCard` block for one holder and for two | one small render function with what differs passed in |
| 3 | `restore.js` `PLAYER_FIELDS` is `playerRegistry`'s `PLAYER_KEYS` | the registry's, exported |
| 4 | "not read, and not because it is forbidden": `draftStore` and `everything.js` | one question on `repository` (`notRead(path)`) |
| 5 | `setFacts` writes by hand what `changeOne` does | `changeOne(id, changed, opts)` for both |
| 6 | `touchDrag.spec`: the touch steps written out again in two tests | the file's `fingerDrag`, moved to the top, with a hook before lifting |
| 7 | found by me: the draft reset and "lead the draft" are pasted into `offlineSend`, `recoverInPlace`, `startGaps`, `heldTwice` | one helper file in `tests/shared` |
| 8 | found by me: `restore.test.js` defines `unsent` once per block | once at the top |

**Left:** "Back to" in `App.jsx` and the choice in `SeasonModal` (two screens, each says a failure its
own way), as the Reviewer said.

Files: the four source files above, `playerRegistry.js`, `repository.js`, tests. Fewer lines than
now.
