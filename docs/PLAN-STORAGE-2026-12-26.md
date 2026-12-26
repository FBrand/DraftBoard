# Replacing localStorage

Draft for review. Nothing here is built, and nothing is measured yet. The ideas
are the Reviewer's, from reading the code.

The user: "start planning localstore enhancment/replacement in your downtime."
To the Reviewer: "No sync, no protection is accepted. Data deletion, storage
limit is not." and "Anything like indexeddb, the browser can not clear on its
own?" To the builder: "Irrelevant once indexeddb is here" (on a full browser).

So two things have to be solved: the **limit** (about 5 MB) and the browser
**deleting** the data. IndexedDB alone solves the limit only.

## Proposal

IndexedDB, the browser's persistent-storage permission shown to the user, and a
backup file.

1. One small module replaces the three users of localStorage for data: the local
   store, the layered store's own work, and the repository's queue of unsent
   writes. One record per document; one database per build. No new dependency.
2. Everything is loaded into memory at start, so reading stays as it is. The two
   places that read storage when they are created (the queue and own work) move
   behind start.
3. Writes are per document, several together in one transaction. Two tabs then no
   longer overwrite each other's own work, which today is one file each.
4. When saving fails, every build does the same: the change stays on screen with
   "your changes are not being kept". Without any storage the app still opens.
   This closes C2, A9 and A10.
5. Deletion: the app says whether the browser granted persistence (it asks today
   and throws the answer away), and offers a backup file. Export Full Session is
   its base and keeps reading today's files.
6. Small settings (view, focus, team, viewed season) stay in localStorage.
7. `storageBudget.js` and `seasonStorage.js` (396 lines) exist because of the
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

Each step gets its tests; 69 test files use localStorage, so shared helpers come
first.

## Not part of it

Firestore's own offline cache: it would add a second queue beside the app's.

## Questions for the user

1. **Data people already have:** copy it over, or start fresh? Recommended:
   copy, once, into an empty database, keeping the old entries for one release.
   Starting fresh is less work, and viewers lose what they did.
2. **Backup:** a download button is enough, or also an automatic copy to a folder
   you choose? The automatic one works only in Chrome and Edge on a computer.
   Recommended: the download first.

An installable app is a further option against deletion, not planned here.
