# A new season gets an empty official free agency board

The user: "fa to automatically be created on first creation of new season." Asked
what goes on it: "1 yes, but empty".

## What happens

When an expert's rollover **creates** a season for everybody, the official free
agency board of that season is created with it: position rows, no players. The
same applies when a rolled-back year is started again, since rolling back removed
the board.

The rows are those of the **official roster** of the season left, so whoever
happens to roll over first does not decide the show's layout. Only where that
season has no official roster are they the creating expert's own. Where neither
has a position row, nothing is created: the app's default layout is only P, K
and LS.

Nothing is created when an expert joins a season that is there, when a viewer
starts a season of their own, or on the local and CSV versions.

## What you will see

- "Official" is offered on Free Agency from the start of a season, and whoever
  looks at it sees rows without players.
- On your own board the bar gains "Take official" and "Fill gaps from official".
  Taking the empty board moves all your candidates to the cut panel; its
  confirmation gives the number first. Filling gaps does nothing.
- No "set by" line until somebody publishes.
- Seasons that already exist do not get the board afterwards. If 2027 is already
  there on the live site, somebody still has to publish its board once.
- Accepted: if two experts start the same year at the same moment, the second
  one's write of the rows is refused and shows as "changes the database refused".
  Nothing is lost.

## Database rules (needs your go for the deploy)

Today only the board's maintainer writes an official chart. Added, inside
`match /seasons/{seasonId}` in `firestore.rules`:

```
      // A rollover that creates a season lays out its official free agency
      // board: position rows, nobody in them.
      match /charts/fa_state_v1/scopes/official/rows/{row} {
        allow create: if isExpert()
                      && request.resource.data.keys().hasOnly(['order', 'l', 'c', 'f', 's'])
                      && request.resource.data.s is list
                      && request.resource.data.s.size() == 0
                      && maintainerOf(seasonId, 'fa_state_v1') == null
                      && exists(/databases/$(database)/documents/seasons/$(seasonId));
      }
```

It gives `create` only: changing or filling a row stays the maintainer's.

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
  maintainer. The chart is written without a version, so that no `meta` document
  goes to `bands`, which the new rule would refuse.
- `firestore.rules`: the create-only case above.

## Test

- Rules: an expert creates empty rows where nobody maintains the board; not with
  a player in one, not with another field, not over an existing row, not in
  `bands`, not on the official roster or anybody else's chart, not for a season
  that does not exist, not where somebody maintains the board, not as a viewer;
  a whole board of rows goes in one write.
- Browser, shared: a creator whose own roster rows differ from the official
  ones rolls over; "Official" is offered on Free Agency with the official
  roster's rows and no players, and no write is refused. A second expert's
  rollover changes nothing.

## Not changed

The official roster, publishing, who may maintain, viewers' own seasons, and each
expert's own boards.
