# Menu changes

## What was asked

The user, 29 Dec:

> remove:
> Manage -> Discard my changes
> trailing ... from menu items
>
> Rename:
> Draft on your own -> Run private Draft
> Claim the lead -> Run official Draft
> Save Picks -> Export Picks
> Start yours again from here?????????
> Release Ownership -> Release Board Ownership

## Change

1. **"Discard my changes" goes:** the menu entry, its window, and `wipeAppData`, which nothing else
   calls (its cases in `boardsAndInit.test.js` go with it, unless one tests something else through
   it: then that one is kept on a fresh store). The guide's paragraph goes. "Discard them" for
   refused changes in the save bar is another thing and stays.
2. **No trailing "…"** on any menu entry (every `label:` in `src/`), and in the guide where it names
   one. Titles, hints and "Loading…" texts are not menu entries and stay.
3. **Renames:** "Draft on your own" → "Run private Draft"; "Claim the lead" → "Run official Draft";
   "Save Picks" → "Export Picks"; "Release Ownership" → "Release Board Ownership". Also where a hint
   or the guide quotes them.

Not in it: "Start yours again from here" (the user asked what it is; I explained and proposed
"Restart private Draft from official" or removing it, unanswered) and "Release lead" (asked).

## Test

Specs that click these entries take the new texts. Unit, lint, the specs that name them, smoke,
phone. With the next push; no merge.
