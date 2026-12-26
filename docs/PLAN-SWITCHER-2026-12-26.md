# The switcher jumps to the right

The user: "Roster/FA viewing official while not maintaining it makes switcher
jump tp the right."

## Measured (Reviewer, 1600 px wide, expert and viewer alike)

The switcher starts at x = 214 on your own roster and 285 on your own free
agency. Viewing the official one it starts at 1457 on both.

## Cause (proven by the Reviewer)

With the line below put in and measured on local, shared and CSV at 1600, 1280
and 390 px, the switcher does not move from your own chart to the official one,
across or down, on Roster or Free Agency (18 cases).

`.top-panel` spreads its children apart (`justify-content: space-between`,
`src/index.css`). Your own chart has stretching spacers after the switcher.
`ViewedChart.jsx` has three children only (title, a 20 px gap, switcher), so the
switcher is pushed to the right edge. Every chart viewed there is affected, not
only the official one.

## Change

One line in `src/components/ViewedChart.jsx`: the same stretching spacer after
`{selector}` that the own chart has.

## Test

One browser test as a viewer, one desktop width, on the local, shared and CSV
builds: the switcher's left and top edges are the same on your own chart and on
the official one, on Roster and on Free Agency. It fails before the change.

## Not changed

The switcher itself, what the bar offers while viewing, `.top-panel`'s style and
the other screens' bars. "Visible to" still shows only on your own chart.
