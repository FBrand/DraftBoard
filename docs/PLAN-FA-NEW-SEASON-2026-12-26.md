# A new season gets its official free agency and roster

The user: "fa to automatically be created on first creation of new season." and,
on what the two hold: "fa is not to be initialized empty, roster is!"

An earlier version of this plan had it the wrong way round (an empty free agency
board) and needed a database rule. Both are withdrawn.

## What happens

When an expert's rollover **creates** a season for everybody, or starts a
rolled-back year again:

- **official free agency** = the official roster of the season left, players and
  all (rows, reserve and cuts);
- **official roster** = the same position rows, nobody in them.

This mirrors what happens to everybody's own two charts on rollover.

Where the season left has no official roster, neither is created: there is
nothing official to carry. The creating expert's own roster is not used instead,
since that would publish a personal chart as the show's.

Each of the two is decided on its own: a board that already exists, or that
somebody maintains, is left alone, and the other is still created.

Nothing is created when an expert joins a season that is there, when a viewer
starts a season of their own, or on the local and CSV versions.

## What you will see

- "Official" is offered on Free Agency and Roster from the start of a season.
- On your own boards the bar gains "Take official" and "Fill gaps from
  official". Taking the empty official roster moves your players there to the cut
  panel; the confirmation gives the number first.
- No "set by" line until somebody publishes.
- Seasons that already exist do not get the boards afterwards.

## How, without a rules change

Any expert may already take a maintainer role nobody holds (SPEC §6). The
rollover takes the two roles, writes the two charts and gives the roles back,
waiting for the store at each step:

1. Read `maintainers`; claim; wait until the claim is answered; check that the
   store names this expert.
2. Holding the role, read the official chart from the store again. If it has
   rows, only release.
3. Write rows and bands; wait until none of them is queued or in flight; only
   then release.

So a second rollover writes nothing, whether it comes while the first holds the
role or after it has released it. If two claim at the same instant, the second
one's claim is refused and shows as "changes the database refused"; accepted.

**Offline, or a write that does not land:** the rollover does not wait for ever.
It finishes, nothing is released, and the creating expert stays maintainer, so
no half-written board is handed over. They can press "Make official" or
"Release".

## SPEC (needs your yes before it is edited)

§5 Seasons, today:

> **The first rollover into a season also creates the consensus board.** It has no
> author, so nobody's arrival would otherwise produce it, and a season without one
> has nowhere to put a shared ranking. Whoever rolls over first creates it
> alongside his own; everyone after him finds it already there.

Proposed, one sentence added at the end:

```diff
  has nowhere to put a shared ranking. Whoever rolls over first creates it
  alongside his own; everyone after him finds it already there.
+ It also creates the official free agency board from the official roster of the
+ season left, and the official roster with the same position rows and no players.
```

## Change

`src/utils/seasonChange.js` (and a helper beside the official charts): where an
expert creates or restarts a season, after the season is written and before it is
marked: claim, write, release.

## Test

- Unit: the two official charts after a creating rollover; nothing without an
  official roster, over an existing chart, or for a held role; nothing for a
  viewer. With a store that answers late, the release goes out only after the
  last chart write is acknowledged; a second creator arriving after the release
  writes nothing.
- Browser, shared: after the first expert's rollover "Official" holds the last
  official roster's players on Free Agency and none on Roster, no write is
  refused and nobody is left maintaining. A second expert's rollover changes
  nothing.

## Not changed

The rules, publishing by hand, who may maintain, viewers' seasons, and each
expert's own charts.
