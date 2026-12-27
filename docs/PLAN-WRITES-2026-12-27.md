# One writing point per record

## The user's words (27 Dec)

- "There is one point and one point only that can write an object. DO NOT BUILD 1000s EVERY TIME!!!!!!!"
- "Find any oint in the app, where not all writes go through a single point. Plan, review, fix!"

Read as: every kind of record has one module that writes it, and everything else calls that
module. "Plan, review, fix" is the go, after your sign-off.

Left out: `scripts/seed-firestore.mjs` writes Firestore in its own batch. It is the setup
script with admin credentials, not the app. Browser preferences that are not records
(theme, zoom, viewed season, backup reminder) stay where they are.

## Found (grep over src and scripts)

Written from more than one place, through `repository`:

| Kind | Writers today |
|---|---|
| players | playerRegistry, seasonPlayers, restore |
| seasons | records.write (seasonChange), seasons.js (round sizes), restore |
| boards | records.write (boardRegistry, seasonChange), boardRegistry commitMany, scoutingState, boardEntries (stamp), restore |
| authors | records.write (boardRegistry, people), seasonChange |
| settings | settingsBinding, seasons.moveShow, restore |
| season setup | seasonInit, seasonPlayers |
| draft_state | draftStore, holding, restore |
| entries, charts, remarks | their store, and restore |

Past `repository`, straight to Firestore (`utils/auth.js`): author_names, authors, admins,
email2author, the revoke batch.

Past the owner of the browser database: appSession, backupFile, adoptWork, appInit call
`device.write` on own work and drafts; appSession and backupFile both put settings keys
into localStorage.

## Owners

| Kind | Only writer |
|---|---|
| seasons, boards, authors, author_names, email2author, admins, settings | `utils/records.js` |
| players | `utils/playerRegistry.js` |
| season setup (marker and cast) | `data/setupStore.js` |
| entries | `data/boardEntries.js` |
| charts, chart_access | `data/depthChartStore.js` (with docSet) |
| draft_state, maintainers | `data/holding.js` (draftStore calls it) |
| remarks, stages, hidden prospects | unchanged: evaluations, stageStore, prospectStore |
| own work taken from a file or moved between identities | `repository.replaceOwn` |
| settings keys taken from a file | `utils/appStorage.js` |

## Changes

1. records.js gets `patch`, `item` (for a batch), `putStored`, `removeAll`. Every other
   write of those kinds calls it. The board stamp in boardEntries' batch is built by
   `records.item`, so it stays atomic.
2. seasonPlayers patches players through playerRegistry and writes `cast` through setupStore.
3. holding.js writes role records and the draft state; draftStore calls it. A restore puts the
   draft's clock only: who leads is never taken from a file.
4. restore.js loses `write()`. Each place calls the owner's put for stored documents. One
   helper, `data/landed.js`, keeps the 20 s limit and the `isLanded` check.
   The owners then do what a normal save does, which restore skips today:
   - entries: stamp the board (today nobody else is told of restored rankings) and mark the
     players into the season;
   - own chart: write the file's visibility for it first, then the rows, then list it.
     Today a chart that was private comes back with the default, visible to experts;
   - players: keep season membership (the `kept` union moves into playerRegistry).
5. auth.js: its Firestore writes go through records.js. Its reads stay. Each admin action
   first requires `repository.isExpert()` (false while a file's data is shown, when a write
   would silently stay in the browser) and then `landed`.
6. `repository.replaceOwn(changes)`: `device.write`, then `recall`. appSession, backupFile,
   adoptWork and appInit use it. `appStorage.writeSettings` for the two importers.
7. `tests/unit/writePoints.test.js`: fails when a file outside the table calls repository
   set, update, remove, commit or commitMany, names another owner's collection in a write,
   imports a Firestore write function outside firebaseAdapter, or calls `device.write`
   outside deviceStore, repository, layeredAdapter, ownDraft, restored. It fails today.

## What can be lost, and failures

- Nothing is deleted and no stored shape changes.
- Failed read: unchanged; restore offers no place it could not read.
- Refused write: restore lists the place as failed, as now. An admin action now throws
  "the database did not take it" instead of Firebase's text, and the refused write also
  shows in the save bar, where it can be discarded.
- Offline: an admin action fails after 20 s (today it hangs) and the write stays queued, so
  it can still land later.
- New author on first sign-in: skipped while a file's data is shown, retried at the next
  sign-in or before the first board is created.
- Made-up file: what is taken from a file does not change. New: the visibility of your own
  chart is read from it; only for your own scope.
- Browsers: no new browser API.

## Why not simpler

Moving restore's helper into `repository` would hide the second writer and keep its faults:
the owners' side effects would still be skipped.

## Proof

Unit: the new test, plus the existing suite. Emulator: restore.spec (adding: the board
stamp moves; a private chart stays private), and the specs that invite, revoke and sign in
for the first time. Rules do not change.

## Reviewer's conditions (signed with these, taken as written)

1. Own drafts: the only writer is `data/ownDraft.js`, and in bulk `repository.replaceOwn`.
2. Admin actions never stay in the queue: what has not landed in 20 s is taken out of the
   queue and reported as not done. This replaces the "Offline" line above. Test: offline,
   invite, time-out, online, reload: no invitation.
3. Visibility from a file is applied only where the database has none for that chart, never
   over an existing one, and the line in the restore list says "visible to experts" or what
   the file says.
4. The owners' put for stored documents writes only fields it knows (`fieldNames`), and never
   `o`, `a` or `v` of an existing board. Test: a file carrying a foreign field.
5. Baseline first: a full run on HEAD before the first change, every red one explained.
   auth.js is its own commit, last, with invite, revoke, make admin and first sign-in run on
   the emulator.

Second round (signed 27 Dec): admin actions and the first sign-in's author record go through
`records.js` with `repository.commitNow` (a transaction: never queued, awaited to its own end,
the record read back where the answer is unclear). `commitNow` is called from records.js only,
and the new test says so. Tested on the emulator with `context.setOffline`, online again
without a reload included. A restore step with no answer says it may still arrive.

Outside this plan, for its own plan afterwards: restore does not offer removed players,
season setup, stages or author names, so "Admin can restore everything" is not met.

## Addendum: condition 3 does not work on `99d01ef` (signed 27 Dec, with three additions)

`restore.spec.js:108` is red: the line reads "Your roster 2026: 1 missing", without "private".
I committed that test without having run it.

Cause: `chart_access` cannot be listed whole (the rule reads
`resource.data.v`). The queries that can are registered only by `openChoices`, which only the
chart picker calls. So from any other screen the read is refused: the restore leaves the
visibility unset (the chart comes back visible to experts), and by the same reading the backup
file does not hold `chart_access` at all, which is so since before this commit.

Fix, one place: the query list moves from `utils/sharedCharts.js` to `data/depthChartStore.js`
as `askAccess(seasonId)`. `openChoices`, the restore plan and `readEverything` call it before
they read. No second list, no rule change. Lost: nothing. A file made before this has no
visibility in it; the restore line then says "visible to experts". Proof: the red test goes
green; it also checks that the exported file holds the chart's access document.

Additions, taken as written:
1. Fail closed: where the visibility cannot be read, the chart is not restored ("could not be
   read from the database"). Where the file says nothing, the line says "visible to experts"
   and is not ticked.
2. A visitor's backup lacked every public chart of the experts, without a word. It has its own
   test, and every list `readEverything()` is refused is named once per kind of person.
3. The list of removed experts is imported from `utils/people.js`; no import circle results.
