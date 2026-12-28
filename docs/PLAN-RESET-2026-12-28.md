# Delete a board, reset a season, reset a stage

## What was asked

The user in this session, 28 Dec, after I listed the relayed requests and asked: **"plan review
implement"**. Earlier today, also direct: "ok. no changes to Discard my changes…".

Relayed by the other cloud session (its quotes of the user, not seen by me):

> "scouting needs delete entry with confirmation modal."
> "own data only, including published. draft, free agency, UDFA signings and roster and boards.
> checklist. backup first, then one item per season. backup, fa, roster preselected, draft, udfa,
> scouting not. fa clears to official, scouting to 1 empty board, draft, udfa, roster to empty"
> "official stuff is not included"
> "also: each phase gets a reset entry in the more menu. phase specific"
> to "Should these single resets also offer a backup first?": "yes, why not"

Its drawing of the delete question: Delete "My board"? / Its ranking and tags will be removed.
[Cancel] [Delete]. Its season window: [x] Back up first, [x] Free agency (back to official),
[x] Roster (empty), [ ] Draft (empty), [ ] UDFA signings (empty), [ ] Scouting (your boards replaced
by one empty board), [Cancel] [Reset].

Its own suggestions, not the user's: replace "Discard my changes…" (**not done**: the user told me to
leave it); nothing is reset if the backup fails; an empty roster keeps its position rows (both taken).

## Design

One module, `utils/reset.js`, used by the season window and the stage entries, so each thing has one
way of being reset. Everything is the current season's, offered only while that season is on screen.

| Item | What happens |
|---|---|
| Free agency | own chart removed, so the official one shows (`removeChart`, own scope) |
| Roster | own chart kept with its position rows; slots, reserve and cuts empty |
| Draft | own draft: numbered picks gone, our numbers back, signings stay |
| UDFA signings | own draft: signings gone, picks stay |
| Scouting | my personal boards deleted, one empty board of mine made |

- "Own": an expert's is what they hold or their own scope; a visitor's is what is in their browser.
  Never: official charts, the consensus board, the live draft, boards somebody else holds, remarks,
  added players.
- **Reset Season…** (Manage menu): the checklist as drawn. The draft items never touch the live draft.
- **Stage entries** in each More menu, each with "Back up first" (ticked): "Reset Free Agency…",
  "Reset Scouting…", "Reset Draft…" (exists; now picks only), "Reset UDFA Signings…",
  "Reset Roster…" (today's "Clear Roster…", renamed). The two draft entries act on the draft on
  screen as today's "Reset Draft…" does: one's own, or the live one for its lead, who has no other
  way to clear it.
- **Back up first**: the file is downloaded before anything changes. If it fails or is incomplete,
  nothing is reset, and it says so.
- After a reset the page reloads and says what was done (not for the two draft entries, which change
  the draft on screen as now).

**Delete this board…** (Scouting More menu), for a personal board that is mine (held by me; a
visitor's made here). Not the consensus or a season's shared board. Question as drawn.
The board's entries are deleted and the record is **marked removed** (`x`), in one commit. No rules
change: the holder may already write both, and `allow delete: if false` for boards stays (a deleted
record would leave entries readable by everybody). A removed board is in no list
(`mayViewBoard` false); its slug stays taken. A restore offers a removed board that the file holds as
missing, and unmarks it. "Reset Scouting" deletes the same way.

## Lost, failed, refused

A refused write stays in the save bar, as any. A backup that fails: nothing reset. Offline: writes
queue; the reload keeps them.

## Tests, each red first

Unit: each item touches only its own (official, consensus, live draft, others' boards unchanged);
draft keeps signings and UDFA keeps picks; delete marks and empties; restore brings a deleted board
back. Rules: a holder empties and marks their board; another expert cannot. Browser: delete with
Cancel and Delete; season window's preselection and one reset run; backup downloaded first.

## Commits

Delete board (with restore); reset module and stage entries; season window; guide.
