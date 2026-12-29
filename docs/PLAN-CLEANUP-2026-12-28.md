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

## Result

Faults: the version 1 file and the reload log are in; season removal needed nothing. Cleanups 1 and 2
are in (builds byte for byte the same; the four paths write the same records). `createRepository`
stays whole but for its saved queue: the cut planned would have left queue and cache calling into each
other across two files (Reviewer). The other three are split. No further splits without an order.

Code lines and complexity of the largest function, without comments and blank lines:

| Function | Lines before / after | Complexity before / after |
|---|---|---|
| `createRepository` (complexity: its `flush`) | 769 / 734 | 37 / 36 |
| `ScoutingView` | 475 / 374 | 84 / 52 |
| `App` | 401 / 212 | 51 / 28 |
| `OwnChart` | 337 / 263 | 21 / 19 |

All four are still over 150 lines.

Phone, CSV build, 390 px, processor slowed four times, median of three runs in milliseconds, before
(`d976127`) and after, back to back on this machine (a slow VM; read the difference, not the figures):

| | First visit | Free Agency | Scouting | Draft | Roster | UDFA |
|---|---|---|---|---|---|---|
| Before, first switch | 3020 | 722 | 768 | 1359 | 644 | 257 |
| After, first switch | 3137 | 736 | 821 | 1396 | 608 | 277 |
| Before, second switch | | 407 | 551 | 1184 | 520 | 217 |
| After, second switch | | 421 | 533 | 1199 | 506 | 249 |

No difference beyond the spread between runs. The Draft tab is the slowest, over a second on every
switch.
