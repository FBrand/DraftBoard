# Plan: no local backend, and the session file is a real backup

User, 27 Dec: "CSV IS local. never asked for 2 of them!" / "For a visitor its
worth shit once the db is gone." / "remove your local version, rebuild session
ex/import as propper backup. plan, reviewer, implement on nightly branch"

## 0. The branch (done: `firebase0.2` merged in, `bd82b1d`)
Take the folder backup out (dropped by the user); clean slate stays and no longer
needs it. `75cff1f` (cross-build patch) is replaced by B.

## A. The local backend goes
1. `backend.js`: `csv` is the default. `localAdapter.js` leaves `src/`; `memory` stays.
2. `npm run dev` and `npm run build` give the CSV version, with `data-example/`
   as its `data/` folder (what `build-csv.sh` does today).
3. `deploy.yml`: the root site is built that way; its storage name comes from
   its folder, so root and `/csv/` keep apart. Takes effect only
   when merged into `master`, which is the user's call. `/csv/` stays.
4. Unit tests: they already run on `memoryAdapter` (967 pass); the four files
   that import the local adapter are moved onto it. It is not kept anywhere.
5. Browser tests (desktop and phone, 62 files) run on the CSV version. The test
   helper writes its state into the visitor's own layer. Biggest part of the work.
   Five files first, with time per test, before the other 57. No assertion goes
   silently: dropped tests are listed with the reason. `tests/csv/` specs that
   then cover the same go.
6. Anything only the local build used (e.g. starting data, "Load Current State")
   goes where nothing else needs it. The seeder and its snapshot stay.

## B. The session file
One format for every version, no backend name in it:
`{format, version: 2, owner, exportedAt, data, own, drafts, settings}`
with `data` = published documents by path, `own` = this person's changes.

1. **Export** reads every collection the person may see, all seasons: settings,
   seasons, authors, names, players, boards and entries, charts, remarks, draft
   state, season sub-collections; for an expert also the invite list, and the
   dialog says the file holds e-mail addresses. Others' private boards are not
   readable and so not in it.
   - `data` is what the person sees, their unsent edits included.
   - A read that fails is named in the file and on screen; the file never passes
     for complete. Offline, "Save to a file" still writes what the page holds.
   - A full read is reused for a day in the same browser.
2. **Import, visitor:** `own` is taken, renamed to the importer. `data` is **not**
   mixed into `own`. It goes to an area of its own, "restored", which takes the
   place of the published data as a whole and lies under `own`. Either live or
   file, never document by document. Live wins whenever the database answers and
   holds a season; the file is used only when it cannot be read, is empty, or the
   person chose it. While it is shown: "Showing the data from your file of
   <date>" with "Back to live".
   - Database gone means no anonymous session either, so a visitor identity that
     needs no Firebase (as on CSV) lets the import go ahead.
   - Tests: Firebase build with database and login blocked, empty browser,
     import: board, chart, draft and published data are there. Same file on
     `/csv/`.
3. **Import, expert:** ownership is judged by the live database, never by the
   file. Written only after a list of differences and a confirm, and only: board
   entries, chart rows and bands, the person's own remarks, their own draft, with
   known fields. Never a board's owner, author or visibility. Frozen seasons, and
   a board of theirs that no longer exists, are listed as not restorable.
4. **Database lost:** the seeder gets `--export <file>` (service account, reads
   everything: the only complete backup) and `--backup <file>` to fill a new
   project. Admins and invites in a file are listed and asked about separately.
   A new project gives everybody a new uid, so boards and charts are mapped to
   their owners by e-mail. Seeding stays in the seeder.
5. **Old files** (version 1, also the root site's `db_` files), last and in a
   commit of its own. Files from `master`'s version have no ids and need the
   review step that exists today.

## The user on this plan (27 Dec, after the first parts)

- Visitor restore stays in the browser: viewers never write to the database.
- "Admin can restore everything." B3 becomes: an expert restores their own places;
  an admin every place in the file, after the list of differences. Today the rules
  let an admin write nobody else's boards, charts or remarks: a rules change,
  built and tested here, deployed only on the user's word.
- "seeder uses CSV files": B4 is dropped. A lost database: the seeder sets up the
  project and first admin, who restores the file in the app.
- "Backup uses local data first. DB reads only, where not present locally": the
  export reads a collection only where neither the page nor the browser's saved
  copy has it. No age limit; the user was told such a part may be old.
- "export from master branch stays importable on firebase": B5 is required.
  `master` files hold the whole local data, one chart per stage and season, no
  owner, some slots without ids. Differences against the published data become
  own work, the charts the importer's own; tested with a file exported by a
  `master` build.

## B3 as settled (user and Reviewer, 27 Dec); replaces B3 above

No rules change. A list of differences per place, each with its own tick, then
written through the app's ordinary writes.

- **Expert:** own boards (a missing one is created again, held), own chart, own
  remarks, own draft.
- **Admin, besides:** seasons and players first; the shared board and official
  charts by taking the publishing role and giving it back; other experts' missing
  boards as unheld ones under their author, created held by the
  admin, written, then released. Settings.
- **A board is its id; one that exists is never copied.** The database's holder
  decides who may write:
  - held by the importer: updated, after the differences are ticked;
  - held by nobody, the importer's in the file: claimed and updated;
  - held by nobody, somebody else's in the file: left, for them to claim;
  - held by somebody else: left, whatever the file says; the list names both;
  - not in the database: created, held if the importer's; an admin creates other
    experts' unheld, under their author (held by the admin, written, released).
- Nothing that exists is overwritten without its own tick. An unheld board can
  only be deleted once claimed: say so.
- A board keeps its id, so a broken-off restore is found, finished and released.
  Each step waits for the store. The admin's browser notes the restore in
  progress and releases only what is noted: a board held by the admin is
  otherwise one they claimed. Tests for both.
- **Season:** entries are only writable in the writer's working season. A place
  of another season says "open that season first"; nothing switches silently.
- **New project:** a board's author cannot be changed later, so authors are
  matched by e-mail before creating; those not signed in there yet are listed as
  waiting. The uid inside an id is mapped too (`b_<uid>_<season>`), or an
  expert would get a second board beside the one made on arrival.
- What the rules refuse is named on the list.
- Tests on the emulator with the real rules: admin on an empty project; one board
  missing and one differing; broken off after the entries and repeated; expert
  with their own file and with the admin's.

## A master file imported by an expert or admin

The user's words ("export from master branch stays importable on firebase") have
no exception. So it goes the restore way: `fromOldLocal()` against the published
data, its changes laid over the published documents they belong to, and that
handed to the same list of places (ticks, roles, blocked places as for any
file). A board made in the old app comes back held by the importer under their
name; charts and remarks under their uid; drafts and settings as their own line.
Players they added there are offered as missing to an expert too (the rules let
any expert create one). The name review runs first, as for a visitor. Test on
the emulator with the master fixture.

## The backend has no name

User, 27 Dec: "Declined. App does not know backend. remove name return from
backend interface."

1. `name` leaves every adapter (firebase, csv, memory, layered).
2. Own work is kept in the area `mine`, unsent writes in `queue`.
3. Nothing is moved from the old areas `mine:*` and `queue:*`.
4. Old session files: `db_own_<anything>_v1` is read as own work; what the word
   says is not used. The cross-build branch in `sessionRecords.js` goes.
5. `layering.test.js` forbids `adapter.name`.
6. User: "CSV and Firebase apps hosted on gh pages shall not share the same
   indexeddb". Each build's database is named by its storage name (`fb:`,
   `csv:`, none for the root), which the build requires; one area `mine` rests
   on that.

## Cost and limits
One export is about 2,500 reads on today's data (one remarks query per player),
and each further board adds about 330 per season. The free tier has 50,000 a
day, and the reminder asks every visitor to export: on a show day ten people can
use half of it. The one-day reuse limits repeats in one browser, not across
people. Cheaper needs a rules change, which needs the user's go.

## Order
0, A, then B1+B2, B3, B4, B5; a commit each. Full test run after A and at the end.
Nothing is pushed.

## The storage name comes from the folder

User, 27 Dec: "No storage name in build", then "Accepted" for: each app names its
storage after the folder it is served from, repository name included.

1. Name = the address's folder, decoded, empty parts dropped, joined by `/`:
   `/DraftBoard/csv/index.html` gives `DraftBoard/csv`, `/` gives nothing.
2. Database `draftboard_<name>`, backup copy `draftboard-copy_<name>` (no folder
   name can make the two meet), settings
   keys `<name>:<key>`, plain keys where the name is empty.
3. `VITE_STORAGE_PREFIX` goes: the refusal in `vite.config.js`, both build
   scripts, both test scripts, `deploy.yml`, `.env.example`.
4. The move of old area names goes too (`data/oldAreas.js`, its test, point 3
   above): those records lie in `draftboard_fb:` and `draftboard_csv:`, which
   are no longer opened.
5. Tests: unit tests for point 1 (`/DraftBoard/csv/index.html`,
   `/DraftBoard/csv/`, `/`, `//`, encoded); the storage switch fixtures stay green. `tests/support/kept.js` tells the builds
   apart by the database name today; in tests all are served at `/`, so it goes
   by the port instead. No browser test of the two databases (user).

What is lost: own work, drafts and settings saved on the live `/csv/` and
`/firebase2/` versions, unless exported there before the push and imported
after. An expert's unsent or refused changes on `/firebase2/` are lost even with
an export (no import takes them), so the save bar must show nothing unsaved
before the push. Moving a site to another folder or domain does the same. The
old databases stay in the browser, taking space: the way back for anyone who
forgot to export.

A folder keeps its backend: another build put into the same folder opens the
same store. In development, every `npm run dev` on one port does.

Goes out in one push with the backup rebuild, so people export once.
