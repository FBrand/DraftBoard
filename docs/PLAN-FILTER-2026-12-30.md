# Scouting's tag filters become one "Filter" drop-down

## What was asked

The user:

> the top bar is cluttered and still does not fit a 1080p screen. "My Board" makes no sense.
> suggestions?

I proposed: (1) the seven tag filters as one drop-down, (2) no "SCOUTING / BUILD YOUR BOARD",
(3) the maintainer line into More, (4) "Visible to" into More; and "Ranking" for "My Board". The
user:

> 1 ok title filter, All becomes none.
> 2 declined
> 3 explain
> 4 declined

So only 1. 3 is explained and undecided; "My Board" was not answered and stays.

## Change

In `ScoutingView`: the seven buttons become a drop-down titled **FILTER**, styled and placed like
GROUP BY, beside it. Options: None, ★ Like, ❗ Avoid, 🔎 Monitor, ✚ Injury, Untagged, Unranked;
"None" is what "All" did. The guide's "the filter buttons" says **Filter**.

## Test

Shared build, red first: an expert on the Scouting screen at 1880 × 960 (a 1080p window as in the
screenshot), on the unmaintained Consensus board and on their own board: the top bar does not
scroll, so "More" is in the window. Choosing "Unranked" lists unranked players only, "None" all.
Then lint, unit, the specs that filter, smoke, phone, push to `firebase0.2-upstream`; no merge.
If the bar still does not fit after this, I report by how much and change nothing else.

## Added: the maintainer line in Scouting (the user's next message)

> maintain/release buttons move into more.
> text: Un maintained or Maintained by \n Name/You

- In Scouting's bar, on the shared board: **Unmaintained**, or **MAINTAINED BY** with the name or
  "You" under it, in the style of the other labelled fields. No button.
- In More: "Maintain shared board" where nobody holds it or the holder has lost access, "Release
  shared board" where you do, "Release their role" for an admin where another holds it, with the
  same question as now. While a claim or release is on its way the field says so, as now.
- Roster and Free Agency keep their line as it is (not asked; I told the user and offered it).
- Experts only, as now. The guide's Scouting text says where the entries are.

Test: in the same spec, the three states by text and the More entries; `maintainers.spec` takes the
entries from More.
