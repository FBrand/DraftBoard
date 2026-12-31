# F: a chosen season is saved before the reload (finding 11)

**Plan only.** Signed by the Reviewer with the two changes below, written in. Built after the user
has said so.

**Cause.** For an expert the chosen season is `viewed` (`v`) on their author record, and the record
wins over the browser's copy (`seasons.viewedSeason`). The write is queued and the page reloads at
once, so the new page can read the record as it was.

**Change 1: choosing a season, and "Back to <year>".** One function in `seasons.js`,
`chooseSeason(id)`, used by `SeasonModal`'s `view()` and the button in `App.jsx`:
- an expert's choice is written with `commitNow`: done or not done, nothing queued, no timer of our
  own. It shows in the page only once the database has it, and the page's settled season is not
  dropped, so nothing moves before the reload;
- on success: the browser's copy is set and the page reloads;
- on failure: the message `now()` already gives ("The database could not be reached. Nothing was
  changed."), and the page stays where it is;
- while waiting the button is off ("Opening…").
A visitor has no record; nothing changes for them.

**Change 2: starting a season.** The same race: the Reviewer saw it 3 of 3 (writes held 1.5 s) for
an expert whose record already has `v`; after Roll over the old season opens. `move()` in
`records.js` writes `viewed` together with `season`, so it is part of the write `startSeason` and
`leaveSeason` already wait for. The `setViewedSeason` after it then only keeps the browser's copy.

Files: `seasons.js`, `records.js`, `SeasonModal.jsx`, `App.jsx`.

**Could break.** Without connection, choosing a season now says so instead of reloading.
Rules and SPEC unchanged.

## Tests, red first

The two golive tests in `draft` ("Draft, an old season", "though the write is slow"), and one new:
Roll over, writes slow, by an expert whose record already has `v`. The push run gets that one or
"Back to".
