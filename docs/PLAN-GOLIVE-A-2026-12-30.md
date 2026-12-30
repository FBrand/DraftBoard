# A: a box nobody typed in stores nothing (findings 1 and 7)

**Declined by the user, 31 Dec. Not to be built.**

**Plan only.** The user's words to the Reviewer: "Let implementer plan fixes for all but no 8".
Built after the Reviewer has signed and the user has said so.

Shared cause: a window copies what is stored when it opens, and later writes its copy back.

## 1. Player card

**Cause.** `Placement` (round, tier), `ScoutingControls` (rank, position rank, two matrix scores) and
`Facts` (year, round, pick, team, previous team) hold each box's content in state from the moment
the card opens, and every blur stores it, typed or not.

**Change.** A box holds its own content only while it has been typed in:
- one small record per card, `typed = { key: text }`; a box shows `typed[key]` where there is one,
  else the stored value as of this drawing;
- blur, and `closeCard`, store only keys in `typed`, and then forget them;
- round and tier are stored together: the one not typed is taken as stored now, not as at opening;
- `Facts` and the matrix scores read the player's record at each drawing, and the card draws again
  when players change (`useStoreChanges`); the `saved` ref and the `numbers`/`matrix` state go.
Files: `ScoutingControls.jsx`, `card/Placement.jsx`, `card/Facts.jsx`. The same card is used on
Draft, UDFA, Roster and Free Agency (`PlayerInfoModal`), so all get it.

**Could break.** Typing then × without a blur must still store (`closeCard` does it). A box cleared
by hand is typed (empty text), and stores "none" as now.

**Signed with these added (Reviewer):**
1. `PlayerInfoModal` copies `boards` once when it opens, so the entry goes stale. It takes the
   active board's entries from the cache as they are now, drawn again with `useStoreChanges` on them.
   No new listener, no reads.
2. A box sends only what it changes (round and tier together, tag alone, position alone). It is
   simple: `applyEntry` already merges partial changes, and the position picker sends one today.
   `commit` becomes `{ playerId, ...patch, updatedAt }`, with name and position added only where
   there is no entry yet (they are needed to make one). Nothing needs the full set. Today's full set
   also writes the caller's position (on Roster: the chart row) into the board; this ends that.

**Not solved here.** An offline page writes over what it has not heard of.

**Turns green:** `tests/golive/shared/cardboxes.spec.js`.

## 7. Settings

**Cause.** `SettingsModal.save` writes positional value, columns, compatible pairs, line-up and round
sizes as they stood when the window opened; only team and app team are compared first.

**Change.** Each of them is written only where it differs from what the window opened with (the
line-up compared as text of the whole table); the Athletic Matrix link the same. Cancel unchanged.
3. (Signed condition) App team has the same fault: `appTeam !== getGlobalTeam()` compares with what
is stored now. It compares with what the window opened with.
File: `SettingsModal.jsx`.

**Could break.** "Reset to default" differs from what was opened, so it is still written.

**Not solved here.** Two experts changing the *same* setting at once: the later Save wins, the
line-up as a whole table. That needs a per-tick write, which I don't propose.

**Turns green:** `tests/golive/shared/settings.spec.js`, the "changed by another expert while my
window is open survives" tests.

## Tests (signed condition 4)

`tests/golive` is not in the push run, so lasting tests, red first:
- one browser test for the card: own board, drag the open player, Tab through, he stays; a round
  typed on Draft's card keeps a tag set elsewhere meanwhile;
- Settings: a unit test on what is written; a browser test if that is not possible.

Before a build is handed in: golive `cardboxes` and `settings` green; `scouting`, `scoutplayers`,
`merge` golive no worse than now.
