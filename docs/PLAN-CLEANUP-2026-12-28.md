# Cleanups and known faults

## What was asked

The user, 28 Dec, after my list of known faults and cleanups:

> perform cleanups, evaluate fixes for known faults. fix if simple and straight forward present if
> not. plan and review as usual
>
> Sign in works. delete night branch

(Night branch deleted: `7c052c6`, local only. Left out with it, as meant: night notes, folder backup,
"Start this season clean".)

## Faults

| Fault | Found | Proposed |
|---|---|---|
| An old (version 1) session file with a made-up owner lays its work over an expert's screen | still so for charts and drafts; published boards no longer show a browser's own work | **Fix, simple:** an expert takes no work from a version 1 file (settings still), and is told so in the confirm. The app writes version 2. An expert loses the rescue of their own old v1 file. |
| Any expert can remove a season that is not the show's | **already fixed**: rules step 3 (`everybodyLeft`), live since tonight | nothing; mark done |
| A test once reloaded during sign-in, with no reload of the app's in the log | the one reload that logs nothing is `auth.js` after `adoptWork`, which happens at sign-in | **Simple:** log it as the other reload does. Not proven to be the cause; a next time will say. |

## Cleanups

1. **`@vitejs/plugin-react` for the dev server only** (the user's relayed wording of 27 Dec): no
   static import; `(await import(...)).default()` where `command === 'serve' && !isPreview`. Check:
   the three builds, dev server's reload of a changed component, preview, Vitest.
2. **One function builds a board record** (`boardRegistry`), used by `createBoard`, `enterSeason`,
   `fromOldLocal` and `asCopies`. No change in what is written; existing tests stay as they are.
3. **Split the largest functions**, behaviour unchanged, one commit each, no test changed but for
   imports. 18 are over 150 lines; these four first:
   - `createRepository` (872): the write queue (pending, sending, refused, parked, saving it,
     retrying, what the save bar is told) into `data/writeQueue.js`.
   - `ScoutingView` (533): the board actions and their windows into a hook and a component.
   - `App` (442): export and import of backups, and the Manage menu, out of it.
   - Roster's `OwnChart` (386): file, paste, sync and official-chart handlers into a hook.
4. **Second half of `firestore.rules`, line by line:** the Reviewer's, as the user had it
   (28 Dec, "Db rule review: reviewer job"). Findings come back as their own plan.
5. **Phone performance:** measured only (first load and tab switches, 390 px, slowed processor) and
   reported. No change without an order.

## Order

Faults; 1; 2; 3 one by one; 5. Each commit to the Reviewer; upstream only, nothing merged.
