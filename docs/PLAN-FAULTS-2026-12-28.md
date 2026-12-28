# Known faults: A40, A31, A43, A41, A29

User, 28 Dec: "Db rule review: reviewer job. Fix known faults." Left out: A32 ("no atm"),
the rules review (Reviewer), A38 (next package change). One commit per item, on
`firebase0.2-upstream`, each with a test seen red first. No rules change.

## A40 and the rest of A31: an unsent change belongs to who made it

`data/repository.js` only.
- Every queued write carries `by: identity()`. `mine = !w.by || w.by === identity()`.
- Only mine are sent, retried, discarded, counted in the save bar, returned by
  `refusedWrites`, laid over a loaded collection, and counted by `isQueued`/`isLanded`.
  The others stay stored, untouched, for when that person is back.
- A newer write by somebody else to the same document replaces theirs, never merges
  with it (a merge would send their fields with the newcomer's rights).
- Signing out reloads the page (`SessionUser.jsx`): what is on screen still holds the
  unsent edits otherwise.
- A backup file takes only my queued writes (`data/sessionRecords.js`).

Lost: an unsent change is dropped if another person writes that same document on the
same browser before its author returns. A write stored before this has no `by` and is
anybody's, as today. Failed read, made-up file: unchanged (a file brings no writes).
This is A31's "stays on retrying after sign-out"; its other points are gone or fixed
(clean slate and folder backup left out; the icon answers 200 on `/firebase2/`).

Test (unit, real repository over the memory adapter): A has a refused and a pending
write; as B nothing is shown, counted or sent, and B's patch of the same document
carries none of A's fields; as A again both are there.

## A43: your own remarks on a card you can only read

`ScoutingControls.jsx`: where `allVoiceNotes` is not given and remarks cannot be
written, draw your own `remarks` read-only, and count them for "Not scouted yet".
Test (browser, CSV): write a remark, roll over, open the old season's card: visible
without the pencil.

## A41: one frame between boards on the first switch (CSV)

Suspected: `usePlayerTags` follows the board in the address while `useBoardPlayers`
still shows the previous one, so old placements carry the new board's stars. Fix:
tags follow the board that is shown. Test: the frame recording of
`tests/shared/boardSwitch.spec.js`, on the CSV build, red first. If it is red for
another reason, the plan comes back to you.

## A29: spreadsheet formulas

`utils/csvUtils.js`: `csvField` puts `'` before a value starting with `= + - @`, unless
it is a plain number; `parseCsvLine` and `csvFile`'s reader take exactly that `'` off
again, so our own files round-trip. Unit test: a name `=1+1` leaves with the `'` and
comes back without; `-3` is untouched.

Lost: a hand-written cell that really starts with `'=` loses the `'`.

## Reviewer's sign-off (28 Dec): signed, with these

- A40: at a page's start the queue is there before the session is, so `mine` is asked anew when
  the identity arrives: views redrawn, the person's own writes sent (test: reload as A, the
  pending write goes out once A is known). Signing out with unsent or refused changes asks first
  and says how many.
- A29: not for a single character; a team of "-" stays "-".
- A41: the cause proven first.
