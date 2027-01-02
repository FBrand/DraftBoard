# B: the spot under the pointer takes the player (finding 2)

**Plan only.** Built after the Reviewer has signed and the user has said so.

**Cause.** `DepthChartGrid`'s `DndContext` names no `collisionDetection`, so dnd-kit takes the
droppable that the dragged *card's rectangle* overlaps most (`rectIntersection`). A card (207 × 46)
held over an empty spot (44 × 44) overlaps the neighbour more, so that wins; on an empty first spot
the row label, which takes rows only, wins and nothing happens.

**Change.** In `DepthChartGrid.jsx`, one function given to `DndContext`:
- only droppables of the dragged thing's `kind` are looked at (`item` or `row`, already in their
  data), so the row label cannot take a player;
- among those, `pointerWithin`;
- of its hits, only those whose node is in `document.elementsFromPoint(x, y)`. `pointerWithin`
  alone knows rectangles only, and would take a spot scrolled out of sight behind the Cut Panel.
With the pointer on nothing, nothing lights and the drop changes nothing.

**Could break.** Dropping "near" a spot no longer takes; nothing lights, so it shows, and the player
stays where he was (accepted by the Reviewer). The highlight stays as it is. Row drags: same
function, rows only. Scouting's ranking list and the draft board have their own contexts.

**Tried in a throwaway copy** (not in this tree): golive `dropaim` and `chartwidth` pass, so the
rectangles follow scrolling during a drag at all three widths. Hidden spots behind the Cut Panel
(8 at 1280, 12 at 1440, 6 at 1600) all light the panel only. Not run: `chartdrag`, `chartmatrix`,
the phone tests (they must show the pointer agrees with the CSS `zoom`).

**Lasting test, red first** (one spec in the push run): by mouse, into a gap between two players,
onto the empty first spot, and at 1440x900 onto the Cut Panel where a hidden spot lies: he is in the
cuts and nobody else has moved. One drop by finger added to `touchDrag.spec.js` if it is small.

**Turns green:** `tests/golive/shared/dropaim.spec.js`; `chartdrag`, `chartmatrix` as far as they
fail on aim. `tests/fast/core.spec.js` and `archivedRoster.spec.js` drag on this chart and must stay green.

## Added condition (Reviewer, 31 Dec)

The drop by finger in `touchDrag.spec.js` is **required**, not "if it is small", with exactly this
case: an empty spot with a filled one after it, on the phone (the test session reports no finger
position reaches it today; not run by us). Golive `phone/charts.spec.js` (`claude/extended-tests`,
183d120) is green on this point before B is handed in.
