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

The app asks `persisted()` at start, which shows nothing, and **no longer calls
`persist()` at start** (`main.jsx`): Firefox asks the person, so it is asked only
on their click.

| State | What the dialog says |
|---|---|
| Granted | "The browser has agreed not to delete this data by itself." |
| Not granted | "The browser may delete this data. A backup is your copy." and the button |
| Refused on click | the same, plus "The browser said no." |
| No such function | "This browser cannot promise to keep it." |

In all of them: clearing site data deletes everything, and on Safari so may 7
days of use without visiting.

## The reminder

A line beside the save notice, "Not backed up: changes since <date>", opening the
dialog. It shows only when **this browser holds work that exists nowhere else**,
changed since the last download, and the oldest such change is **more than a day
old**.

- That work is: a local build's data, a person's own work over a backend, own
  drafts, and unsent writes. What hydration wrote is not a change.
- Somebody who changed nothing never sees it, nor an expert whose work is all in
  the database.
- **"Backed up" means a download was started.** The app cannot know the file was
  saved, and says "Last download started <date>. Check that the file is there."

## Restoring after all site data is gone (A25)

Today a file does not bring a viewer's chart back: their work is filed under an
identity the new browser does not have. It appears in chart paths, the author
record and board fields.

- A file says whose it is from now on: the identity, and whether it was a
  signed-in expert.
- **Renamed only for a signed-out viewer's own file, imported by a signed-out
  viewer:** every place the old identity appears becomes the new one. Files made
  before this do not say; a signed-out viewer importing one with a single
  identity in it takes it as theirs.
- **An expert importing a viewer's file** (or anybody else's): their own work and
  unsent writes are **not** taken, and the dialog says so. An expert's next edit
  would otherwise publish what was never published.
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
- The reminder: absent after a cold start and for an expert; present a day after
  a viewer's change; gone after a download.
- The dialog's four states, with `navigator.storage` replaced.
- The session files of before still import.
