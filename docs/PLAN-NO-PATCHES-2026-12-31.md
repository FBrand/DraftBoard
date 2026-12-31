# The patches, replanned (E1, stored duplicates, E3)

**Plan only.** The user, 31 Dec: "implement only, if you can ensure: all properly fixed, not patched
over and free of new bugs signed of by reviewer". Replaces E1 in `PLAN-GOLIVE-E` and the banner
section of `PLAN-SAME-PICK`, and changes E's item 5. Built after the Reviewer has signed.

## E1. The draft unlocks when access is confirmed, without a reload

**Cause.** What could not be read at the start is not read again: `repository.unread` keeps it,
followed collections alone recover, and `useDraftState.unreadable` stays set for the life of the page.

**Change.**
- `repository.rereadUnread()`: reads each collection in `unread` again and tells its listeners.
- `useDraftState`: the start (`loadInitialData`) runs again when an `attempt` number changes. It
  first clears `unreadable` and the refusal; what it sets is what is stored. No loading screen.
- `App.jsx`: when access is confirmed (by itself or by Retry) and something was unread:
  `rereadUnread()`, then `attempt` up, and the open stage is mounted anew (its key carries the
  number), so it loads as it does on arrival. Once per confirmation, so it cannot loop.
**Lost:** an open card or typed text in that stage, which was showing incomplete data and could not
be saved. The top bar, messages and waiting changes stay.
**Size:** about 40 lines. **Test:** shared, open with the database away, bring it back: the banner
goes, a pick can be made, no page load happened.

## Stored duplicate picks are settled where they show

**Cause.** Two records hold one pick number; the pick list shows the first (`find`), so the second
cannot be seen, and nothing but Load Picks changes a number.

**Change.**
- `RightPanel.jsx`: a pick two records hold shows both, each with "Keep this one", where the draft
  can be changed.
- `draftMoves.keepPick(state, number, playerId)`: the other line leaves the draft; `writeDraft`
  already clears the pick from a player no longer listed. The number stays held, so nothing is
  vacant (SPEC §6).
- One line under the top bar while there is one, "Pick 12 is held twice.", for a phone, where the
  list is closed. No space taken otherwise.
**Size:** about 35 lines. **Test:** unit, the move; browser, two records at one number: both shown,
keep one, the other is undrafted, after a reload too.

## E3. Restore offers what one's own unsent changes may write

**Cause.** `restorePlan` offers players, settings and the draft clock to admins only, although the
rules let any expert write players and settings (not the show, not the app's team), and the lead the
clock.

**Change.** For an expert who is no admin, the documents in **their own file's** `unsent` list that
fall in these three are offered too, under the usual ticks. Nothing else of the file's: an older
copy of other people's work is not for them to write back. The rules decide as always.
`restore.js`, about 20 lines. **Test:** unit on the plan: a non-admin's own unsent player and
setting are offered, somebody else's difference is not.

## Not replanned, and why

- **Item 5's `unsent` list:** with E3 it is the record of what was not sent, offered back by the
  rules. No second path is added.
- **Item 10's 55 s:** where the browser says it is offline the bar says so at once. Where it believes
  it is online, a write offline never fails, so time is the only sign there is.

## With these (Reviewer's points, 31 Dec). Where they differ from the text above, they count.

**E1**
1. `attempt` is also in the dependencies of the three effects that follow the lead's draft, read
   one's own draft and follow it. They take the season once and would otherwise stay deaf.
2. The draft's start runs again only where `unreadable` is set. Elsewhere the draft is in use, and an
   unwritten pick and Undo's history must stay.
3. `rereadUnread()` fails again: the banner and its Reload button stay, nothing is mounted anew.
4. A viewer never gets "access confirmed": the same recovery also runs on the browser's `online`
   event, where something is unread.
   **Not solved:** database unreachable while the browser stays online, for a viewer: Reload.
Test, red first: after the recovery the lead makes a pick and it arrives without a click.

**Stored duplicates**
5. No ⇄ on a number two hold (`swapPick` would put one player there twice). "Keep this one" goes into
   Undo's history.
6. Tapping "Pick 12 is held twice." opens the pick list.
Tests, red first: no ⇄ while doubled; keep one, Undo brings both back.

**E3**
7. Only the unsent change's own fields are merged onto what the database holds now; never the file's
   whole document. An unsent write of a whole record (not a merge) is written only where there is no
   such document now; otherwise it stays in the file.
8. Each document by itself, so one refused again does not take the others down. A pick is offered
   only while its number is free in that draft; otherwise it is shown blocked: "pick 12 is taken".
Tests, red first: older fields of the file are not written back; a taken number is blocked; one
refusal leaves the rest written.

## Signed (E1, stored duplicates, E3), with this for E3

A whole-record write is what `rename()` makes (every correction of name, position or school), so
under point 7 none would come back from the file. The cause is fixed: **`rename()` writes only what
it changed** (name, position, school, aliases, `updatedAt`) as a merge, as `setFacts` does, and
`setHidden()` the same. This also ends a second fault: a correction on a page that has not heard of
somebody else's change writes the old value back. `playerRegistry.js`, about 10 lines. Unit test,
red first: B changes the team, A's stale page renames, the team stays.

Point 7's exception stays for what is then still whole: records newly made (`writeMany`), and
changes left whole in the queue by the version before.

The viewers' "Not solved" (point 4) stands. Built only after B, F and the same-pick check are signed.

## The player pool after a failed read (Reviewer's point, 31 Dec)

Where only the boards or entries failed at the start, the recovery reads the pool again
(`refreshPool`). **This case was never seen to fail in a test:** aborting one request takes the whole
Firestore connection down. The case in `startGaps.spec.js` passes with and without the change and is
a guard only. Accepted by the Reviewer as that.
