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
