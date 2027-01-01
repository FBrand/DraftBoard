# A saved file never holds a change in place of a record

**Plan only.** The user: "implement only, if you can ensure: all properly fixed, not patched over and
free of new bugs signed of by reviewer". From the Reviewer's probe of a12df27: after a start without
the database, "Save to a file" writes `{s:'New'}` over the copy's whole player, and says players were
read. An empty database then gets that stump.

## Cause

`repository.published()` lays unsent changes over nothing where the collection was never read, and
`backupFile.held()` puts the result in the record's place.

## Change

| # | Where | Change |
|---|---|---|
| 1 | `repository.published(path, known = {})` | Lays the unsent changes on `known` plus what the store said. Not read whole (never read, or players still scoped to one season): a change of fields with no record under it is left out; without `adapter.published`, the cache does not count as the store's answer. Read whole: as now, a change may create. |
| 2 | `backupFile.held()` | `repository.published(path, copy[path])`: the change lies on the copy's record. A waiting removal now takes the record out of the file too (it stayed in before). |
| 3 | `everything.js`, the `saved.players` merge | Same call with `saved.players`: a scoped page has the same fault there. |
| 4 | `layeredAdapter` | A sent change of fields that made a document where the collection never answered, or is scoped (`firebaseAdapter` says which), is **marked**. The screen still shows it (`view` unchanged); only `published` leaves marked ones out. A whole write or an answer from the store clears the mark. |
| 5 | `restore.js` partial line | Only for a path a restore handles (players, seasons, boards, entries, settings, season lists, charts, remarks, draft clock). The user's words: the record's name, else "a player", "a season", "a board", …; never an id or "all". |

The failed-read fallback `copy[path] ?? published(path)` is covered by 1. Restore's check stays, for
files already written.

**Left as it is:** a change the database has already accepted, in a collection this page never read,
is not in the file; the copy's older value is, and a restore shows "different", unticked.

## Tests, red first

- Copy holds Joe Doe whole, database out of reach, change `{s:'New'}`, file: whole player, new school.
  That file into an empty database: whole player, new school.
- No copy: no `players` record in `data`, the change in `unsent`, restore shows the blocked line.
- Players scoped, waiting change on a player outside the scope, copy has them: whole record.
- A change sent for a never-read collection, per kind (members, maintainers, draft clock, authors,
  settings, season setup, boards, seasons, a player outside the scope): shown as before, not in
  `published`.
- A whole record written offline (new player, entry, remark), read or not, copy or not: in the file.
- A waiting removal: read and never read give the same file.
- Waiting `seasons/<s>/members` and `author_names` changes: no restore line.

Existing tests stay. One commit.
