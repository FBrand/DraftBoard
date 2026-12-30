# A: a box nobody typed in stores nothing (findings 1 and 7)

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

**Not solved here.** A typed box still writes the whole board entry from what the page holds. The
entries of the shown board are followed live, so that is current; an offline page is not.

**Turns green:** `tests/golive/shared/cardboxes.spec.js`.

## 7. Settings

**Cause.** `SettingsModal.save` writes positional value, columns, compatible pairs, line-up and round
sizes as they stood when the window opened; only team and app team are compared first.

**Change.** Each of them is written only where it differs from what the window opened with (the
line-up compared as text of the whole table); the Athletic Matrix link the same. Cancel unchanged.
File: `SettingsModal.jsx`.

**Could break.** "Reset to default" differs from what was opened, so it is still written.

**Not solved here.** Two experts changing the *same* setting at once: the later Save wins, the
line-up as a whole table. That needs a per-tick write, which I don't propose.

**Turns green:** `tests/golive/shared/settings.spec.js`, the "changed by another expert while my
window is open survives" tests.
