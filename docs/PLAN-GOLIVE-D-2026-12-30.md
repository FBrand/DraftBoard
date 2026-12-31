# D: a merge that would lose a pick is not offered (finding 4)

**Not now (the user, 31 Dec: "D not now"). Not to be built until they say.**

**Plan only.** Built after the Reviewer has signed and the user has said so.

**Cause.** `merge` (`playerRegistry.js`) takes over only the facts the kept record lacks and turns
the other into a pointer, whose pick no longer counts. With two picks the second is gone for good
(SPEC §6: a pick is never left vacant). Where only the folded one has a pick, the pick has to be
written onto the kept record: only an expert writes it, and in the show's draft only the lead. For
everybody else the database refuses with no reason (the rule is right).

**Change.**
- One function, `mergeRefusal(kept, folded)`, gives the reason or nothing:

| Case | Said |
|---|---|
| both have a pick, and year or number differ | "These two hold two different picks (2026 #5 and #12). A player has one, so they cannot be merged." |
| the folded one has a pick, and it cannot move: it is in the show's draft and one is not the lead, or one's writes are not shared (viewer, CSV build) | the kept one has none: "B has a pick, which you cannot move. Open B's card and fold A into it: the pick stays." Otherwise: "Only the lead can merge these." |
| anything else | nothing: merge as now |

- `MergeDuplicate.jsx`: a found name with a reason is off, the reason under it. Before the click.
- Where the pick does move, it moves whole: number, round, year, team and "signed" from the folded
  record, not only the ones the kept record lacks. Else a kept record with another class year takes
  the number into that year, and the draft it came from has a hole.
Files: `playerRegistry.js` (or a small file beside it, for the lead and show-season imports),
`MergeDuplicate.jsx`.

**Could break.** Two records of a veteran carrying the *same* past pick still merge. Two carrying
different ones (wrong data) do not until the wrong one is corrected on its card. The check reads
what the page holds: a pick made while the dialog is open is still caught by the database.

**Not changed.** Rules, SPEC.

**Signed with these added (Reviewer):**
1. `merge()` itself asks `mergeRefusal` just before it writes, not only the list: a lead with a
   second page passes the rules, and a pick made meanwhile would be lost. The dialog says the reason.
2. One more case: one has a pick in a year, the other is an undrafted signing of that year
   (`isUdfa`): "One was picked in 2026, the other signed undrafted that year, so they cannot be
   merged."
3. **Not solved** (by the code, not tried on screen):
   - a chart holding both then shows him in two spots; both read as the kept record, nothing breaks;
   - a private draft holding both lists him at two numbers; other people's cannot be seen.
   No warning in the dialog: the card would have to load both charts and one's private draft first.

## Tests, red first

- unit: `mergeRefusal`, one case per row; the pick moved whole;
- shared (push run): two picks are refused with the reason, nothing changed.

**Turns green:** `tests/golive/shared/merge.spec.js`.

## Added 31 Dec: the user's "D1, 2 need fixing, 3 ok" (signed)

This replaces "Not solved" (condition 3).

**D1. A chart holding both records shows the player twice.** `readChart` (`depthChartStore.js`): where
slots of one player are stored under **different** ids, the first one stays, in the order rows,
Injury Reserve, Cut Panel; the others are left out. The ids are compared before `fatSlots` replaces
them. So a starter is kept over a cut, and two records folded into a third still leave one slot. The
arrival and place of a dropped slot are lost. Nothing is written at the merge: each chart reads right
and is stored that way at its next save. A player signed twice under one id is not touched.

**D2. A private draft holding both lists the player twice.** Nothing is removed by itself: that would
leave a number vacant (SPEC §6). A function in `utils/` compares the draft's lines, picks and signings,
through `canonicalId` (an own draft keeps the old id). The pick list marks the pick "same player
twice"; the owner swaps it with the swap button that is there. So a pick and a signing of one player
are covered, on the pick's line. `RightPanel.jsx`. Covers other people's drafts too.

**Not solved (to tell the user):** two signings of one player, both records signed, are in no pick
list and are not marked.

Tests, red first: unit, `readChart` with both ids, with two records folded into a third, with the kept
one in the Cut Panel and the folded one a starter; unit, the `utils/` function.
