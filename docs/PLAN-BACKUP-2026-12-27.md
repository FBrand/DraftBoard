# Plan: no local backend, and the session file is a real backup

User, 27 Dec: "CSV IS local. never asked for 2 of them!" / "For a visitor its
worth shit once the db is gone." / "remove your local version, rebuild session
ex/import as propper backup. plan, reviewer, implement on nightly branch"

## 0. The branch
Take the folder backup out (dropped by the user); clean slate stays and no longer
needs it. `75cff1f` (cross-build patch) is replaced by B.

## A. The local backend goes
1. `backend.js`: `csv` is the default. `localAdapter.js` leaves `src/`; `memory` stays.
2. `npm run dev` and `npm run build` give the CSV version, with `data-example/`
   as its `data/` folder (what `build-csv.sh` does today).
3. `deploy.yml`: the root site is built that way. Takes effect only when merged
   into `master`, which is the user's call. `/csv/` stays.
4. Unit tests: the old adapter moves to `tests/support/` as a stand-in store.
   It is not shipped.
5. Browser tests (desktop and phone, 62 files) run on the CSV version. The test
   helper writes its state into the visitor's own layer. Biggest part of the work.
6. Anything only the local build used (e.g. starting data, "Load Current State")
   goes where nothing else needs it. The seeder and its snapshot stay.

## B. The session file
One format for every version, no backend name in it:
`{format, version: 2, owner, exportedAt, data, own, drafts, settings}`
with `data` = published documents by path, `own` = this person's changes.

1. **Export** reads every collection the person may see, all seasons: settings,
   seasons, authors, names, players, boards and entries, charts, remarks, draft
   state, season sub-collections; for an expert also the invite list. Others'
   private boards are not readable and so not in it. No unsent writes.
2. **Import, visitor:** `own` is taken, renamed to the importer. `data` is laid
   into the own layer too when the published data cannot be read or is empty, or
   when the person ticks "restore the data from the file". Otherwise it is left,
   so later changes by the experts keep arriving.
3. **Import, expert:** only the importer's own places (boards they own, their
   chart, their remarks, their draft), shown as a list of differences and written
   only on confirm. Nothing else is written from a file.
4. **Database lost:** `seed-firestore.mjs --backup <file>` fills a new one
   (service account, run by the admin). Seeding stays in the seeder.
5. **Old files** (version 1, also the root site's `db_` files): what differs from
   the published data is taken as own changes, for a visitor.

## Cost and limits
One export is about 2,500 reads on today's data (one remarks query per player).
The free tier has 50,000 a day, so about 20 exports a day across everybody.
Cheaper needs a rules change, which needs the user's go.

## Order
0, A, then B1+B2, B3, B4, B5; a commit each. Full test run after A and at the end.
Nothing is pushed.
