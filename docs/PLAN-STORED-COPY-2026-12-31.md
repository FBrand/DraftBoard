# An untouched roster is a stored copy

**Plan only.** The user's words, 31 Dec: "4 stored copy", to "Should an untouched roster keep
following the official one, or be a stored copy?". Built after the Reviewer has signed and the user
has said so.

**Today.** Somebody with no chart of their own reads the official one (`depthChartStore.readFrom`)
and follows it until the first change, which writes their own.

**Change.** Opening Roster or Free Agency with no chart of one's own stores the official one as one's
own, once. One function beside `saveState` (`officialVersion.js`), called by both views after the
charts are loaded and again when the official one arrives. It stores only when all of these hold:
- the season can be edited (`canEdit`);
- one's own chart and the official one have both been **read**, neither failed: unread is not empty,
  and a copy must never be written over a chart that was not read;
- there is no chart of one's own;
- the official one holds at least one player. A new season's empty rows are not copied, or the copy
  would stay empty.
The copy is not an Undo step. Reading from the official one stays as it is, for the moment before the
copy and for a season that cannot be edited.

**What follows from it.**
- "Yours" no longer changes when the official one does. "Official" in the chart switch shows it;
  Take official and Fill gaps bring it in.
- Viewers too (their copy stays in their browser), and the CSV build: after the first visit, new
  files no longer reach "Yours".
- An expert's copy is listed like any own chart, so others see it in the switch though nothing was
  changed in it.
- One write per position row, plus reserve and cuts, per person, season and stage.

**Assumed, to be confirmed:** Free Agency the same as the roster; viewers the same as experts.

**Texts.** `USER_GUIDE.md` line 90 ("Until your first change, yours is the same as the official one
and follows it.") becomes "The first time you open it, you get your own copy of the official one.
Later changes to the official one don't reach it."

**SPEC §"Taking the official version" needs the user's permission.** Last paragraph, now:
"Somebody with no version of their own sees the official one, read-only. The moment he changes
anything, that becomes his own version, forked from what he was looking at — nobody has to decide
where to start before starting." Proposed: "Somebody who opens the roster or free agency with no
version of their own is given a copy of the official one as their own. Later changes to the official
one do not reach it; Take official and Fill gaps from official bring them in."

**Tests, red first.** `tests/shared/officialUntouched.spec.js` asserts the opposite today and is
turned round: looking stores a copy; a later official change does not reach it. Unit: nothing is
stored where one's own chart was not read, and none from an empty official one. `officialVersion`
and golive chart tests stay green.
