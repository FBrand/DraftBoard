# B: the spot under the pointer takes the player (finding 2)

**Plan only.** Built after the Reviewer has signed and the user has said so.

**Cause.** `DepthChartGrid`'s `DndContext` names no `collisionDetection`, so dnd-kit takes the
droppable that the dragged *card's rectangle* overlaps most (`rectIntersection`). A card (207 × 46)
held over an empty spot (44 × 44) overlaps the neighbour more, so that wins; on an empty first spot
the row label, which takes rows only, wins and nothing happens.

**Change.** In `DepthChartGrid.jsx`, one function given to `DndContext`:
- only droppables of the dragged thing's `kind` are looked at (`item` or `row`, already in their
  data), so the row label cannot take a player;
- among those, `pointerWithin`: the one the pointer, or the finger, is in.
With the pointer on nothing, nothing lights and the drop changes nothing.

**Could break.** Dropping "near" a spot no longer takes: the pointer has to be in it or in the Cut
Panel or Injury Reserve, which are large. Where two overlap (a card inside the Cut Panel),
dnd-kit orders the smaller first. The chart is scaled with CSS `zoom` on a phone, which the phone
tests must show the pointer still agrees with. Row drags: same function, rows only.
Scouting's ranking list and the draft board have their own contexts and are not touched.

**Turns green:** `tests/golive/shared/dropaim.spec.js`; `chartdrag`, `chartmatrix`, `chartwidth`
as far as they fail on aim. `tests/fast/core.spec.js` and `archivedRoster.spec.js` drag on this chart.
