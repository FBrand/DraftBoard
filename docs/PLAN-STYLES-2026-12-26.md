# Visibility yellow, owner white

The user: "visibility should have your yellow style everywhere, owner the older
white one. keep clearly distinguishable."

## How this reads it

On 26 Dec at 00:03 the user wrote: "Whose Board/Ranking/etc. dropdown style goes
bak to how it was, this is ugly." That was about whose board. `977a5ce` did
that, and also took the yellow off "Visible to", which was not asked for.

- **Visibility** = the controls that say who can see something.
- **Your yellow style** = the look of the small tag filters on Scouting (gold
  text, thin border, square corners). "Visible to" had exactly that look until
  `977a5ce` (26 Dec, 00:22), when it was turned into a white pill; the sentence
  above came the same afternoon.
- **Owner** = whose board, roster or free agency it is, and who holds or
  maintains it.

## Visibility controls: all become yellow

| Control | Where | Today | After |
|---|---|---|---|
| Visible to | Scouting, on your own board | white pill | gold text, thin border, square corners, same height |
| Visible to | Roster, on your own chart | white pill | the same |
| Visible to | Free Agency, on your own chart | white pill | the same |
| Who can see it | New Board dialog | white form field | gold text only |

## Owner controls: all stay white, unchanged

| Control | Where | Look |
|---|---|---|
| Board / Roster / Free agency choice | Scouting, Draft, UDFA, Roster, Free Agency | white text, the chosen one bold |
| Maintain it / Release | Scouting (shared board), Roster, Free Agency | white pill |
| Claim This Board / Release Ownership | Scouting, More menu | menu item |

## Pictures (`docs/plan-styles-2026-12-26/`)

- Roster: `roster-today.png`, `roster-proposed.png`
- Scouting: `scouting-today.png`, `scouting-proposed.png`
- Dialog: `new-board-today.png`, `new-board-proposed.png` (gold text; say if you
  want the thin border there too)

The proposed pictures were made by injecting the style into the running page; no
code was changed for them.

## Change

One class on the four drop-downs (`ChartSelector.jsx`, `ScoutingView.jsx`,
`CreateBoardModal.jsx`) and its rule in `src/index.css`.

## Test

As an expert: the four drop-downs have the gold text colour; "Group by" and the
chosen name in the board and chart choices do not.

## Not changed

The owner controls, "Group by" (white pill, it is not visibility), the tag
filters, sizes and positions in the bars.

## Found on the way, not part of this

`--gold` is used three times in `src/index.css` and never defined, so the chosen
board or chart name, its underline and the line under the top bar come out white
or not at all instead of gold. Defining it would turn the owner choice gold,
against "owner the older white one". Listed as A23.
