# A new season gets an empty official free agency board

The user: "fa to automatically be created on first creation of new season." Asked
what goes on it: "1 yes, but empty".

## What happens

When an expert's rollover **creates** a season for everybody, the official free
agency board of that season is created with it: position rows, no players. The
same applies when a rolled-back year is started again, since rolling back removed
the board.

The rows are those of the free agency board the creating expert gets (from the
roster they leave); without one, the default rows.

Nothing is created when an expert joins a season that is there, when a viewer
starts a season of their own, or on the local and CSV versions.

## What you will see

- "Official" is offered on Free Agency from the start of a season, and whoever
  looks at it sees rows without players.
- On your own board the bar gains "Take official" and "Fill gaps from official".
  Taking the empty board moves all your candidates to the cut panel; its
  confirmation gives the number first. Filling gaps does nothing.
- No "set by" line until somebody publishes.

## Database rules (needs your go for the deploy)

Today only the board's maintainer writes an official chart. Added: any expert may
**create** a row of the official **free agency** board that holds **no players**,
while nobody maintains that board. Changing or filling it stays the maintainer's.

The rules go out **before** the app is pushed, or the creating expert is told
the write was refused. A push does not deploy rules.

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
+ It also creates the official free agency board, empty: the position rows and
+ no players.
```

## Change

- `src/utils/seasonChange.js`: where an expert creates or restarts a season,
  write the rows to the official board, unless it already has one or a
  maintainer.
- `firestore.rules`: the create-only case above.

## Test

- Rules: an expert creates empty rows where nobody maintains the board; not with
  a player in one, not over an existing row, not on the official roster, not as a
  viewer; the whole board goes in one write.
- Browser, shared: after the first expert's rollover "Official" is offered on
  Free Agency with rows and no players; a second expert's rollover changes
  nothing.

## Not changed

The official roster, publishing, who may maintain, viewers' own seasons, and each
expert's own boards.
