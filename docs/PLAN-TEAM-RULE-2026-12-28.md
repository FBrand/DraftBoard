# Whose team is written onto a player

The user, 28 Dec, word for word, after I described the built rule ("the show team is what gets
written onto shared players; an expert's roster writes it where their team matches"):

> 1 no. Lead/maintainer sets official team. Everyone else doesn't.

and later:

> Admin sets apps team. Only used to initiate expers team.
> Rename board to season year.

(The rename is done: 2221a78.)

## Reading

- The app's team (`settings/app`, admin) is only what an expert's own team starts as, and what
  shows where nobody chose one. Nothing is written from it.
- A player's club is written by the live draft's lead and by a chart's maintainer, from their own
  team. No other expert writes it. A visitor's writes stay in their browser, as now.

## Changes

- `draftStore` / `useDraftState`: `draftTeam` goes; the live draft, like one's own, uses
  `getSessionTeam()`. The team props through App, DraftView, UdfaView, UnrankedModal go back to the
  default.
- `appSettings.signingClub()`: a visitor: own team. An expert: own team where they hold the roster
  maintainer role of the season on screen, else null. (Callers: `recordSigning`, roster import.)
- Settings: "Show's team" becomes "App team", "The team experts start with." Guide the same.
- Rules: unchanged (the key stays admin-only).

## Not changed

- A club corrected by hand on a player card is a correction of a fact, not a team being set.
- "Make official" copies a chart; it writes no player, as before. The maintainer's signings and
  import write the club when made.

## Tests, each red first

Unit: lead with own team LV and app team KC: a pick of ours writes LV; expert without the role
whose team equals the app's: a signing writes no club, past or present; with the role: writes it;
visitor: writes to their own. Grep the specs for the old rule before the commit.

## What the user then decided, and what is built

> Draft, udfa Accepted.
> Adding players to own roster/fa never sets team

and, asked whether "Make official" gives the roster's players the maintainer's team: "Yes".

So: the lead's draft and undrafted signings record the lead's team; adding to one's own roster or
free agency never sets a club, for anybody; "Make official" on the roster gives everybody on it
(depth chart and reserve) the maintainer's team.
