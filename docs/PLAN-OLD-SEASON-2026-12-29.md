# An old season's Roster and Free Agency are read-only on screen

## What was asked

The user, 29 Dec:

> app let me modify an old seasons roster, reloading removed the changes. why is the roster editable?

and, after my answer and the proposed fix:

> Plan review fix push

## Cause

`saveState` (`utils/chartState.js`) refuses when `canEdit({ kind: 'stage' })` says no, and neither
view asks before letting somebody edit. So the change shows, is dropped, and is gone at the next
load. Meanwhile:

- "+ Sign Player", "+ Add Candidate" and the two imports write the player's record, and make a new
  one for an unknown name (`recordSigning`, `applyRosterRows`, `UnrankedModal`), old season or not.
- "Take official" and "Fill gaps from official" say they did it.

## Change

In `RosterView` (OwnChart) and `FreeAgencyView` (OwnChart): `const locked = !canEdit({ kind: 'stage' })`,
the same question the save asks. While locked:

- the depth chart gets `readOnly` (it has it, `ViewedChart` uses it): no dragging, no row or spot
  controls, no "+ Add Position";
- not drawn: "+ Sign Player" / "+ Add Candidate", Undo, and from the menu: Sync, Auto-Fetch, Paste,
  Import Roster CSV; Import Positions, Import Candidates CSV;
- `OfficialBar` gets `readOnly`: no "Take official", no "Fill gaps", and no "your first change makes
  it yours";
- stays: the exports, the template, the player card, the chart selector.

It locks for the save's other two refusals too (access not yet checked; a file's data shown), where
changes are dropped the same way. The banner that says why is there already.

Not changed: the save's own guard; the player card's fact editing (a fact about the player, not about
the season's chart); the maintainer control; Draft, UDFA and Scouting, which ask already.

## Test

`tests/fast/archivedRoster.spec.js`, red first: roll over, open 2026, on Roster and on Free Agency
none of the controls above is there and a player cannot be dragged; after rolling back they are.
Desktop and phone. Then unit, lint, the roster and free agency specs, phone tests, push to
`firebase0.2-upstream`. No merge.
