# Replacing localStorage

Draft for review. Nothing here is built, and nothing is measured yet. The ideas
are the Reviewer's, from reading the code.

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
6. Deletion: the app says whether the browser granted persistence (it asks today
   and throws the answer away), and offers a backup file. Export Full Session is
   its base and keeps reading today's files.
7. Small settings (view, focus, team, viewed season) stay in localStorage.
8. `storageBudget.js` and `seasonStorage.js` (396 lines) exist because of the
   5 MB and go, as far as nothing else needs them.

## The main risk

A reload right after a change. localStorage saves at once when the page closes;
IndexedDB cannot promise that. Writes start immediately, and change-then-reload is
measured in Chromium, Firefox and WebKit. If anything is lost, only the changes
not yet confirmed are also noted in localStorage.

## Order, each step usable on its own

a. Measure: change then reload; start-up time with ten seasons in memory.
b. The module, own work and the queue on Firebase and CSV.
c. The local build, and moving existing data over.
d. Persistence shown, backup file.
e. Remove the size handling.

Moving data over (step c, and own work and the queue in b): a page still open on
the old version keeps writing to localStorage after the copy. Entries that
changed since the copy are copied again at the next start.

Each step gets its tests; 69 test files use localStorage, so shared helpers come
first.

## Not part of it

Firestore's own offline cache: it would add a second queue beside the app's.

## Questions for the user

1. **Data people already have:** copy it over, or start fresh? Recommended:
   copy, once, into an empty database, keeping the old entries for one release.
   Starting fresh is less work, and viewers lose what they did.
2. **Backup, and what can still be lost.** No browser storage is safe from the
   person clearing it, and a browser may refuse persistence.
   - *Download button, with a reminder of how old the last backup is:* everything
     changed since the last download is gone if the data is cleared, or dropped
     by a browser that refused persistence.
   - *Also an automatic copy to a folder you choose:* at most the changes not yet
     written out are lost. Chrome and Edge on a computer only; elsewhere it is
     the download case.

   Recommended: the download with its reminder first, the folder after it.

3. **Installable app:** should the app be one that can be added to the home
   screen? It is the only thing that stops Safari's 7-day deletion without the
   user doing backups, and only for those who add it. Recommended: yes, as its
   own step after the move.
