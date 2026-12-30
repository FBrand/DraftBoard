# Load Picks: two players on one pick number

Signed by the Reviewer, 30 Dec.

**Not to be built yet:** the user's word on it has come only through another session. It is built
once the user says so to the implementer or the Reviewer.

## The fault (confirmed by the Reviewer)

A picks file with two different players on one pick number: the review says "All clear", both are
stored with that number and the clock moves past it. Neither `importPicks` nor the review compares
numbers. The same player twice is already held back.

## Change

- `utils/reviewRow`: which rows of a review hold a draft pick number another row holds. Only draft
  picks (`isDraftPick`): a signing's "UDFA" is not a number and never collides.
- `ImportReview` / `ImportModal`: **both** lines are marked, their status reads "pick 12 more than once",
  they count as problems, and Import stays off until one of them is left out (✕).
- The number cannot be typed in the review (the field is fixed for a picks file), so no other way
  to collide arises there.
- Numbers are compared through `draftPhase` (`isDraftPick`, `pickNumberOf`), not the raw field,
  which can be a number or text.
- A line that is also a repeated player counts as one problem; leaving the right line out clears
  both.
- Nothing else: the rule applies to the file only, as the import replaces every pick.

## Test

Unit: two players on one number; the same number on three; signings not colliding; no clash once a
line is left out. One browser test on the review, red first: a file with two players on pick 1 has
Import off and both lines say so; after leaving one out, Import stores one pick 1. Then lint, unit,
the pick-loading specs, smoke, phone, push; no merge without the user's word.

## Added 31 Dec: duplicates already stored (signed)

Signed on condition that the user confirms the "?" means this item.

The user's word on the open list: "? Needs fixing". **Read as this item; to be confirmed.**

Where the draft on screen holds one number twice, and it can be changed, a banner under the top bar
says: "Pick 12 is held twice. Export Picks, then Load Picks." Like the season banner: seen on a
phone, where the pick list is closed, and no space taken without a duplicate. The export holds every
line, signings included, and the review above then marks both lines. `DraftView.jsx`. Nothing is
removed by itself. Test, red first: a stored duplicate shows the banner, at phone width too; without
one there is none.
