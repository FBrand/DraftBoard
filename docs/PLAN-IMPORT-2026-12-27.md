# Backup import and export, finished (plan 3)

Builds on PLAN-WRITES.

## The user's words (27 Dec)

- "Old master files. Go through the common matcher! Get imported in full. Manual confirmation
  if no exact match."
- "once that is done finish the Backup import/export im waiting for a whole day at this point.
  and do it right this time"
- Earlier: "export from master branch stays importable on firebase", "Each owner backs up
  their own", "Admin can restore everything", "Backup uses local data first".

## Inventory of an old `master` file (test file, counted)

| In the file | Today | After |
|---|---|---|
| boards, entries (1313), remarks, seasons, draft state | taken | taken |
| charts (roster, free agency) | left out if any player on them is uncertain | taken |
| anything naming an uncertain player | left out, named | taken after confirmation |
| players (722; 23 changed after filling) | added players taken, changes not | changes listed, see B |
| authors | not taken | not taken: their boards become the importer's |
| season setup marker, view and tab settings | not user data | not taken |
| settings: position value, team, matrix address, viewed season | taken | taken |
| `stages` (none in the test file) | not taken | taken if present, via `stageStore` |

## A. One matcher, confirmation, nothing left out

- `fromOldLocal(data, published, me, choices)`: no skipping. Every file player who concerns the
  work and has no exact match (`match()`, unchanged) is returned as a question.
- The questions are shown in the existing import review (`ImportModal`/`ImportReview`/
  `reviewRow`, preset `session`): pick a candidate or "new"; "new" preselected where there is
  no candidate; nothing else preselected. Import is disabled while one is open. Cancel: nothing
  changes. "Leave this line out" stays, as the person's own choice.
- `fromOldLocal` runs again with the answers, then as today: restore list for an expert or
  admin, `takeBackup` for a visitor.
- Deleted: the `undecided`/`left`/`unsure` code and its notes.
- Cost to the person: about 110 rows in the test file (measured earlier with this matcher:
  111). Counted again on this code before it goes to you.

## B. Player corrections made in the old app (A37)

For matched players whose record was changed after the file was filled: name, position,
school, athletic matrix and removal, where they differ. Offered in the restore list as
"Player corrections from the old app", never ticked by itself; a visitor gets them as their
own. Written by `playerRegistry`. Team and draft facts follow from charts and drafts, as now.
The app also rewrote records itself, so this list can hold lines the person never typed.

## C. A restore offers everything its file holds

Today `restorePlan` offers no removed players, season setup, stages or author names, and no
invites or admins, although the file has them.

| Kind | Writer | Who |
|---|---|---|
| removed players | `prospectStore` | admin |
| season setup, cast | `setupStore` | admin |
| stages | `stageStore` | admin |
| own author name | `records` | each their own (rules allow no other) |
| invites, admin rights | `records`, by `commitNow` | admin, never ticked: a revoked person would come back |

Stays out, and the list says so: other people's private boards and charts (not in the file),
publishing roles and the draft lead (who holds them is not a backup's to say).

## D. A made-up owner in a version 1 file (A32, open, live)

A version 1 file's own work is believed about its owner; for an expert it lies over their
screen and their next edit publishes it. Proposed: an expert takes no own work from a version 1
file and is told so; drafts and settings still come in. **Needs the user's yes**; not built
without it.

## What is lost, failures, made-up files, browsers

Nothing is deleted. Failed read: a kind that cannot be read is not offered; the review does not
open without the player list. Refused write: listed as not restored; unanswered: said so. A
made-up file: known fields only, through the owners; invites never by themselves. No new
browser API.

## Why not simpler

Loosening the matcher to avoid the questions contradicts "manual confirmation if no exact
match". A second review screen would be a second one.

## Proof

- `storageSwitch.spec.js:38` is red today (since e190738) and goes green.
- `masterFile.spec.js`: answers the questions, then checks tag, board, chart, picks.
- Unit: every chart and entry of the test file arrives once all questions are answered
  (counted against the file). Restore: a project emptied of the C kinds gets them back.

## Reviewer's sign-off (27 Dec): signed with these; D stays with the user

- A1. The review writes nothing. Not `settleIds()` (it creates players and fills blanks at
  once). An expert's "new" players stay a line in the list, as now.
- A2. A file that needs both questions (`sessionIds` for names without an id, then this one)
  asks once: one screen, each person once.
- A3. The counted number goes to the user before the build, with the question whether they want
  one button "take the only candidate" for rows with exactly one, same name. Nothing
  preselected. Counted on c530175 code, test file against the seed snapshot: 111 rows, 108 with
  one candidate, 107 of those the same name.
- B. A visitor ticks the player corrections too; none by itself.
- C1. Removed players are not ticked, unless the whole season is missing.
- C2. Author names are left out.
- C3. Invites and admin rights: every address on its own line with its own tick, off.
- Proof before "finished": a table, every cell run on the real builds: visitor, expert, admin x
  CSV, Firebase x new file, live version's file, master file x same browser, empty browser,
  database gone; what does not apply is named. The review with 111 rows at phone width. The
  Reviewer runs their own set on top.

## The user's answers (27 Dec, relayed by the Reviewer)

A3: no "take the only candidate" button; every uncertain player is confirmed one by one.
D: "no atm". Not built; A32 stays open and known. Not to be asked again.

## Amendment (signed 27 Dec): the old app's "stages"

`prospects_v1` in a season's stages is not copied: this app reads none of it. Its three parts:
- `players` (typed under "+ Add Players", a record only after a later load): matched or asked like
  anybody else, then marked as of that season's class, unranked (`seasonPlayers.addToSeasons`).
- `hidden` (removals, by name): resolved through the file's own players, then asked like anybody
  else; a line "Players you had removed" per season, written by `prospectStore.writeHidden`, never
  ticked by itself. A record's `h` flag goes the same way. Built with B.
- `edits`: the old app renamed the record too wherever there is an id, so B covers them.

## From the old browser tests (27 Dec)

`sessionIds.spec.js` (switched off) is deleted. Its check, that an old session file asks who is
meant and stores that id, belongs to this plan's review and needs its test here.
