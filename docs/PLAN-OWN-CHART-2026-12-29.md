# Everybody has a roster of their own; "official draft"

## What was asked

The user, 29 Dec:

> No. You are wasting space again. aannnd building bullshit. why u showing official, when I select
> mine?

> Your get a roster automatically. no showing official bullcrap. official is not editable.
> rename live draft to official draft!

I said back, unanswered: the copy is made from the official one; it does not follow later official
changes ("Take official" does that); Free Agency the same way.

## Today

With no chart of one's own, "Yours" draws the official one (`depthChartStore.readFrom`), editable;
the first change stores the whole chart as one's own. A season entered by rolling over writes own
charts at once (`initialiseSeason`); the others do not.

## Change

1. **Made on opening.** Roster and Free Agency, `OwnChart`: once the person is known and the charts
   are read, with no chart of their own, the official one is written as theirs. Only
   - where the save is allowed (not an old season, access checked, no file data shown);
   - where their own chart **was read**, and found empty: never after a failed or unanswered read,
     which would write the official over their work;
   - where an official chart exists. With none, nothing is written and the empty chart is theirs on
     the first change, as today.
2. **Where it cannot be made** (an old season without one), "Yours" is not offered; "Official" is
   selected, read-only.
3. The bar says "Your own roster" and, as now, who set the official one and when. The "Showing the
   official … your first change makes it yours" text goes.
4. **Not a change to back up:** the automatic copy does not set off the backup reminder for a
   visitor.
5. "Reset Free Agency" still ends on a copy of the official one; "Reset Roster" on the empty chart.
6. **"official draft"** for "live draft" in every text on screen and in the user guide.

Visibility of the new chart is the default, as for any chart saved today, so every expert who opens
a stage is listed in the chart switcher.

SPEC lines 343-345 say the opposite of point 1. No SPEC edit: the new wording goes to the user.

## Test

The specs that hold "looking makes no copy" (`officialUntouched`, `onlyLooking`, `csv/looking`) say
the opposite after this: rewritten to the new behaviour, red first. New: an own chart that could not
be read is not written over; an old season without an own chart shows Official only. Unit, lint,
rules, shared and phone tests (in halves, to stay under 8 minutes), push upstream. No merge.
