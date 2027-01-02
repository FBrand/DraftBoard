# C: Undo takes back only one's own step (findings 3 and 6)

**Declined by the user, 31 Dec. Not to be built.**

**Plan only.** Built after the Reviewer has signed and the user has said so.

## 3. Undo restores the whole earlier picture

**Cause.** All three undos keep the whole earlier state and write it back: `useUndoableState`
(Roster, Free Agency), `useBoardUndo` (Scouting), `history` in `useDraftState` (Draft, UDFA). A
change from elsewhere is shown (`adoptRemote`, the followers) but the kept state is not touched,
so Undo takes that change away too.

**Change.** One rule in all three: **Undo works only while what is stored is still what one's own
last step left.** Otherwise the earlier steps are dropped.
- After each own step (and each Undo) remember a text of the stored state, read by the reader the
  page already uses (`loadState`, `scoutingState.loadState(board)`, `readDraft`/`readOwnDraft`),
  keys and board entries sorted. One small helper, used by all three. Comparing the *stored* state
  on both sides avoids mistaking the echo of one's own write for somebody else's.
- Before the next step is pushed, and before an Undo: texts differ → drop the history.
- Roster, FA, Scouting: the Undo button is off while they differ. Scouting keeps this per board.
- Draft: the text is taken where the draft is saved (the persist effect). With the history dropped,
  the Draft screen's Undo takes back the **latest pick**, as when there is no history (SPEC §6).
  So in the measured case one Undo on page A removes the last of B's three picks, not all three.
  UDFA's Undo does nothing then.
Files: `useUndoableState.js`, `useBoardUndo.js`, `useDraftState.js`, `RosterView.jsx` and
`FreeAgencyView.jsx` (hand in the reader), one helper in `utils/`.

**What one loses.** After a change from elsewhere, one's own earlier steps cannot be undone.
Keeping them would mean undoing single changes instead of states: much more code, not proposed.

**Could break.** A reader that answers differently before and after the store confirms a write
would grey out Undo after one's own step. `core.spec.js` (undo), `undoPicks`, `leadRecords` and
golive `chartmatrix` (random drags and undos) must show it does not.

**Not solved.** A change not yet heard of (offline) cannot be noticed.

**Signed with these added (Reviewer):**
1. No text of the whole state at every drawing (328 entries on a phone). It is taken after one's own
   step and when the follower reports a change; the button reads the resulting yes/no.
2. UDFA's Undo is off while there is nothing of one's own to take back, not a button that does
   nothing (`useDraftState` hands the yes/no to `UdfaView`).
3. A refused write puts the stored state back. The follower reports it, the text differs from what
   one's step left, so the history is dropped and no older state is written over the refusal. In the
   unit test.

Not handed in without golive `chartmatrix`: it decides whether one's own echo is told apart.

## 6. Roster and FA import cannot be undone

**Cause.** Both `applyImport`s go through `history.reset`, on purpose at the time. SPEC §9: Undo
"steps back through what you did there".

**Change.** Both use the undoable `setState` (`useRosterFiles` gets it instead of `history`); the
comment saying otherwise goes.

**Not undone.** An import also writes facts onto the players (how they arrived, previous team,
year). Undo puts the chart back, not those facts.
**Left as is.** "Take official" and "Fill gaps from official" also reset history; not in the finding.

## Tests, red first

Lasting (in the push run):
- unit: the hook drops its history when the stored text has changed, keeps it after its own write;
- shared: on a chart, a second page's change survives the first page's Undo; a case in
  `twoLeadPages.spec.js` for Update Our Picks then three picks elsewhere;
- import, then Undo, restores the chart (FA and Roster).

**Turns green:** golive `chartdrag` F5, `scouting` S14 "another tab", `charttools` F7.
