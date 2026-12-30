# G: the rest (findings 12, 14 to 20; 13 is `PLAN-SAME-PICK`)

**Declined by the user, 31 Dec. Not to be built.**

**Plan only.** Built after the Reviewer has signed and the user has said so. No rule or SPEC wording
changes. Every item gets a test red first.

## 12. A file that is no player list is read as players

**Cause.** A first line without a `name` column is taken as data, whatever it says.
**Change.** The parsers answer "no rows", so each import says what it already says for an empty file.
- Board files (`dataParser.parseRankings`): without a `name` or `group` header the first line must be
  the old form, `group,name,position,favourite`: its first cell empty or a number like `1` or `1.3`.
- Roster, FA, UDFA (`boardCsv.parseNamedRows`): without a `name` column the file is refused if its
  first cell starts with `<`, `{` or `[`, or a cell of the first line is a column word (position,
  school, team, id, spot, zone, round, tier, tag, overall, pos, player). Typed lists without a
  header keep working.
- Picks (`sessionSerializer`): a line without a header counts only with a whole number or `UDFA` as
  `overall`. Nothing left: "No picks found in that file." (today nothing is said).
  Only files without a header: files with one also carry invites (`MCI`) and older labels. Unit test
  with a real export that has signings and an invite.
**Could break.** A typed board list without a header whose first column is no tier was misread before
(the second column as the name) and is now refused. A list with other headings and none of these
words still gets through; every import but New Board shows it for review first.
**Test to change.** golive `draft` "a file that is not a picks file" expects the review window; it
will get the message instead.

## 14. Update Our Picks takes anything

**Cause.** `PicksModal` keeps whatever `parseInt` makes a number of and drops the rest silently.
**Change.** Each entry must be a whole number from 1 to the last pick (`lastDraftPick()`), none
twice. Otherwise the window stays open and names them: "Not a pick: 0, 3.5, 999. Twice: 32."
An empty box is still allowed.
golive `draft` D5 (both builds) expects the old dropping; the Reviewer tells the test session.

## 15. One player twice on a chart (user: not allowed)

**Cause.** The Sign (Roster) and Add (FA) form does not look at who is on the chart.
**Change.** The form gets the ids on this chart (rows, Injury Reserve, Cut Panel) through the
`takenIds` it already has for the draft. For such a player the buttons are off and it says:
"Already on this chart (WR). Move the card instead." (the row's label, or "Cut Panel", "Injury
Reserve"). A player folded into another counts as the same one (`canonicalId`).
`UnrankedModal.jsx`, `RosterView.jsx`, `FreeAgencyView.jsx`. Imports already refuse one player
twice; "Fill gaps from official" and the sync skip who is there.
**Green:** golive `signing` "signed a second time".

## 16. Rolling over into an older year

**Cause.** `startSeason` refuses an older year only if that season exists.
**Change.** It refuses any year not later than the one worked in. `SeasonModal` says, where there is
no such season: "A new season must be later than 2027."

## 17. New Consensus Board by two experts at once makes two

**Cause.** `createBoard` gives it a random id.
**Change.** The shared board gets the id `enterSeason` uses (`b_consensus_<season>`), written
`ifAbsent` in the same `commitNow`: the second writes nothing and sees the first one's.
`boardRegistry.js`, `useManageMenu.jsx`. A shared board cannot be deleted, so no removed one holds
the id.
**Green:** golive `manage` "two experts at once make one board".

## 18. Restore tells a non-admin "The database holds everything in this file"

**Cause.** `restorePlan` leaves out what only an admin may write.
**Change (signed).** `restorePlan` also names the kinds that differ and only an admin may restore
(shared board, seasons, settings, players, season lists, invites, official charts, draft clock).
`RestoreDialog` shows "The database holds everything in this file." only where that is true, and
otherwise **one** sentence: "Only an admin can restore what else differs: shared board, players,
settings." No counts, no boxes.
**Green:** golive `restore` "does not claim the database holds everything"; "no admin is not offered
it" stays green (no box).

## 19. A changed display name reaches open pages only after a reload

**Cause.** `openBoards` reads `author_names` once and never follows it.
**Change.** `repository.readyVia(AUTHOR_NAMES)` instead of `ready`, as the players already are: it
loads through a listener that stays. The remarks on a player card are drawn again when a name
changes.
**Cost in reads.** Loading: as now, one per published name. Then one per changed name per open page.
After more than 30 minutes without connection Firestore reads the names again (one each).
**Green:** golive `experts` "another person's open page shows the new name without a reload".

## 20. The picture export names a "Print Board" button

**Change.** `exportBoard.js`: "Could not generate the board image. Try your browser's Print (Ctrl+P)
instead." The app has a print layout.
