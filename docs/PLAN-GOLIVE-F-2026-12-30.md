# F: choosing a season waits for the write (finding 11)

**Plan only.** Built after the Reviewer has signed and the user has said so.

**Cause.** For an expert the chosen season is `viewed` (`v`) on their author record, and the record
wins over the browser's copy (`seasons.viewedSeason`). `SeasonModal`'s `view()` and the "Back to
<year>" button (`App.jsx`) write it and reload at once; the new page can read the record as it was.

**Change.** One function in `seasons.js`, `chooseSeason(id)`, used by both:
- it writes as `setViewedSeason` does, and waits with the existing `landed([AUTHORS], …)`;
- it does **not** drop the season the page has settled on, so nothing on the open page moves to the
  new season while it still holds the old one's data;
- then the caller reloads.
While waiting the button is off ("Opening…") and the Seasons window stays open; "Back to" the same.
Where the database does not answer in 20 s: "Your choice could not be saved yet. It opens once it
is." and no reload. The write stays queued.
A visitor has no write; nothing changes for them.
Files: `seasons.js`, `SeasonModal.jsx`, `App.jsx`.

**Could break.** Choosing a season takes as long as the write (usually not to be seen). Without
connection it now says so instead of reloading into the old season.

**Not in the finding.** Rolling back waits for its writes already. Starting a season also writes and
reloads without waiting (`startSeason`: `moveToSeason`, then `setViewedSeason`), so it may have the
same race; not tried, not changed here.

## Tests

The two golive tests in `draft` ("Draft, an old season", "though the write is slow") are the red
ones; one of them goes into the push run.
