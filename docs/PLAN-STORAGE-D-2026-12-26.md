# Step d: what the browser keeps, and a backup

Part of `PLAN-STORAGE-2026-12-26.md`, which the user approved ("1 yes"). Not
built yet.

## Where it appears

**Manage → Backup…**, on every build, opens one dialog:

- whether the browser has agreed to keep the data,
- when the last backup was downloaded,
- **Download backup** (the file Export Full Session writes today),
- **Ask the browser to keep it**, where it has not agreed.

Export and Import Full Session stay where they are.

## Keeping the data

Chrome, Edge and Safari decide silently (Chrome by how much the site is used), so
`persist()` **stays at start** there, and people who never open the dialog get the
promise. **In Firefox**, which asks the person, it is called only on their click
(recognised by "Firefox" in the user agent). `persisted()` says which state it
is, showing nothing.

| State | What the dialog says |
|---|---|
| Granted | "The browser has agreed not to delete this data by itself." |
| Not granted | "The browser may delete this data. A backup is your copy." and the button |
| Refused on click | the same, plus "The browser said no." |
| No such function | "This browser cannot promise to keep it." |

In all of them: clearing site data deletes everything, and on Safari so may 7
days of use without visiting.

## The reminder

A line beside the save notice, "Not backed up: changes since <date>", with "Back
up" (opens the dialog) and "Not now". Pictures: `plan-storage-d/`. It shows only when **this browser holds work that exists nowhere else**,
changed since the last download, and the oldest such change is **more than a day
old**. It has a **Not now**: gone for 7 days, and back only if something changed
since. The date of the last backup stays in the dialog.

- That work is: a local build's data, a person's own work over a backend, own
  drafts, and unsent writes. What hydration wrote is not a change.
- Somebody who changed nothing never sees it, nor an expert whose work is all in
  the database.
- **Export Full Session counts as a backup**: it writes the same file.
- **"Backed up" means a download was started.** The app cannot know the file was
  saved, and says "Last download started <date>. Check that the file is there."

## Restoring after all site data is gone (A25)

Today a file does not bring a viewer's chart back: their work is filed under an
identity the new browser does not have. It appears in chart paths, the author
record and board fields.

- An import replaces what is held **only for the parts it takes**. What it does
  not take from the file leaves what is held alone, one's own unsent writes above
  all. (Today an import first removes every area.)
- A file says whose it is from now on: the identity, and whether it was a
  signed-in expert.
- **Renamed only for a signed-out viewer's own file, imported by a signed-out
  viewer:** every place the old identity appears becomes the new one. Files made
  before this do not say; a signed-out viewer importing one with a single
  identity in it takes it as theirs.
- **An expert importing a viewer's file** (or anybody else's): the file's own work
  and unsent writes are **not** taken, the dialog says so, and what the expert
  holds stays. Own drafts and settings are taken. An expert's next edit would
  otherwise publish what was never published.
- **An expert importing a file from before this step**, which does not say whose
  it is: if the one identity in its chart paths is theirs, everything is taken,
  queue included. The identity is looked for in the unsent writes' paths too: an
  expert's charts are in the database, so their file may hold no chart. Another identity, or none: only own drafts and settings, and the
  dialog says that work and unsent writes were left.
- **A viewer importing an expert's file:** the chart becomes the viewer's own;
  unsent writes are dropped.
- **Unsent writes (`pending_writes_v1`)** are taken only where the file's identity
  is the importer's.

Room is left for one open question to the user: a file from `/firebase2/`
imported on `/csv/` and the other way round (the file names the backend). If yes,
it is a step in the same import.

## Tests

- All site data cleared (IndexedDB, localStorage, the Firebase session), then
  import: own board, chart and draft, on all three builds.
- An expert importing a viewer's file publishes nothing and takes no queue.
- An expert importing a file from before this step: their own, and somebody
  else's; what they held stays where the file is not taken.
- The reminder: absent after a cold start and for an expert; present a day after
  a viewer's change; gone after a download, after Export, and for 7 days after
  "Not now".
- The dialog's four states, with `navigator.storage` replaced.
- The session files of before still import.
