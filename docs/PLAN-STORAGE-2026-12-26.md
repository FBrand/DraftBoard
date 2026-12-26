# Replacing localStorage

Draft for review. Nothing here is built. The ideas and the measurements are the
Reviewer's.

The user: "start planning localstore enhancment/replacement in your downtime."
To the Reviewer: "No sync, no protection is accepted. Data deletion, storage
limit is not." and "Anything like indexeddb, the browser can not clear on its
own?" To the builder: "Irrelevant once indexeddb is here" (on a full browser).

So two things have to be solved: the **limit** (about 5 MB) and the browser
**deleting** the data. IndexedDB alone solves the limit only.

## What it has to fix

| Issue | What happens | Covered below |
|---|---|---|
| Data can be deleted | Clearing the browser removes everything, and the browser may do it itself. The app asks for protection and ignores the answer. | Partly, see Safari |
| About 5 MB | All versions under one address share it. One local season with ten experts' remarks was about 3.1 MB. | Yes |
| Two open tabs | A viewer's own work is one stored file; the last tab wins without a warning. The queue of unsent changes is one entry too. | Partly: not on the same document |
| Storage full | Firebase and CSV keep the change on screen with a warning; local drops it and says it is there. | Yes |
| Storage blocked | The shared site does not open; local says storage is full. | Yes |
| Writes block the page | Each save rewrites a whole entry. | Yes, not measured |
| Related changes | The page closing between two writes keeps only the first. | Yes, for what is handed over together or in the same turn |

## Safari

Safari deletes a site's script-writable storage, IndexedDB and localStorage
alike, after 7 days of Safari use with no interaction with the site. Web apps
added to the home screen are exempt
([WebKit, Tracking Prevention](https://webkit.org/tracking-prevention/)).
Secondary sources say the persistence permission does not lift this; WebKit's
page does not say either way. So moving to IndexedDB does not help here. What
does: the app being installable and added to the home screen, or a backup.

## Proposal

IndexedDB, the browser's persistent-storage permission shown to the user, and a
backup file.

1. One small module replaces the four users of localStorage for data: the local
   store, the layered store's own work, the repository's queue of unsent writes,
   and a viewer's own draft (`ownDraft.js`, `own_draft_<season>`). One record per
   document; one database per build. No new dependency.
2. Everything is loaded into memory at start, so reading stays as it is. The two
   places that read storage when they are created (the queue and own work) move
   behind start.
3. Writes are per document; those handed over together, or made in the same
   turn, go in one transaction. Two tabs then no
   longer overwrite each other's own work on **different** documents, which today
   is one file each. Limit: on the same document the last tab still wins, and an
   open tab does not see the other's change until it reloads.
4. The queue with two tabs: both load the same waiting changes and both send
   them. Each queue record carries a version. A tab removes only exactly what it
   sent, so its confirmation cannot delete a newer change the other saved. Before
   sending it reads the record again and skips it if the version is no longer the
   one it holds, or an older value would be sent over a newer one. A change the
   other tab makes while a send is already under way can still be overtaken.
5. When saving fails, every build does the same: the change stays on screen with
   "your changes are not being kept". Without any storage the app still opens.
   This closes C2, A9 and A10.
   A database that **could not be read** is not an empty one: nothing is written to
   it or noted until a later page has read it, the notice says the saved work is
   not shown, and nothing reloads the page by itself (found in review of b and c).
6. Deletion: the app says whether the browser granted persistence (it asks today
   and throws the answer away), and offers a backup file. Export Full Session is
   its base and keeps reading today's files.
7. Small settings (view, focus, team, viewed season) stay in localStorage.
8. `storageBudget.js` and `seasonStorage.js` (396 lines) exist because of the
   5 MB and go, as far as nothing else needs them.

## Reload right after a change (measured)

Headless Playwright 1.55.1 on a throwaway page, not the app. WebKit here is the
Linux port, not Safari. Leaving = reload in the same turn, one tick later, or
closing the tab; 40 tries each.

| Change, then leave | Chromium | Firefox | WebKit |
|---|---|---|---|
| 1 document, IndexedDB | 120/120 | 120/120 | 119/120 |
| 328 documents in one transaction, IndexedDB | 0/120 | 13/120 | 0/120 |
| write started only in `pagehide`, IndexedDB (80 tries) | 0 | 0 | 0 |
| localStorage, same cases | kept every time | every time | every time |

A transaction was all or nothing. So IndexedDB alone loses large changes (an
import, a rollover), and **a note in localStorage is needed**:

- written at the moment of the change, removed when the transaction is confirmed;
- read and applied at start before anything else is read, respecting the version,
  so an old note does not go over a newer record;
- one key per tab, or two tabs overwrite each other's notes;
- the old entries stay and may already fill the 5 MB. If the note cannot be
  written, IndexedDB goes on alone, and "not being kept" appears only if
  IndexedDB fails too.

Start-up, loading everything into memory (730 players, 10 experts' remarks, 9,081
documents, 3.5 MB a season): 1 season 0.2-0.3 s; 10 seasons 2.0-2.8 s, 4.1 s on a
Chromium slowed four times. One record per collection would be 0.5-0.8 s but
rewrites a whole collection on every save, so one record per document stays.

## Order, each step usable on its own

a. Measure (done, above).
b. The module, own work and the queue on Firebase and CSV.
c. The local build. **b and c are released together**, so people start fresh
   once. Before that release people have to be told to export.
d. Persistence shown; the backup download, with a reminder of its age. An import
   files a viewer's work under **whoever is importing**: after all site data is
   cleared, or deleted by Safari, the viewer is somebody new, and today's file
   does not bring their roster and free agency back on Firebase or CSV (A25).
   Test: all site data cleared, then import, shows own board, chart and draft on
   all three builds. A viewer's file holds only their own work, so old files do
   this too.
e. Remove the size handling.
f. Automatic backup copy to a chosen folder (Chrome and Edge on a computer).
g. Installable app, for Safari's 7-day deletion.

**Existing data is not copied: the new storage starts fresh** (the user). What is
only in a browser today stops showing: a local user's work, a viewer's own
changes, an expert's unsent changes. The old entries are left untouched, and
Export Full Session before the switch, imported after it, keeps the work.

The small settings survive the fresh start and can point at what is gone:
`own_season_v1` and `viewed_season_v1` at a season a viewer had started. The app
then has to open in the show's season.

Tests on the real app, beyond each step's own: change then reload with one
document and with an import; a viewer's season settings after the fresh start; a
Full Session file exported before the switch and imported after it, showing a
viewer's own board, chart and draft, on local, Firebase and CSV.

Each step gets its tests; 69 test files use localStorage, so shared helpers come
first.

## Not part of it

Firestore's own offline cache: it would add a second queue beside the app's.

## Decided by the user

- Existing data: "Data people already have: start fresh".
- The rest "as recommended": the backup download with its reminder first, the
  folder copy after it, and the installable app as its own step.

Not a go to build.
