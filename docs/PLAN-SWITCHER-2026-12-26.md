# The switcher jumps to the right

The user: "Roster/FA viewing official while not maintaining it makes switcher
jump tp the right."

## Measured (Reviewer, 1600 px wide, expert and viewer alike)

The switcher starts at x = 214 on your own roster and 285 on your own free
agency. Viewing the official one it starts at 1457 on both.

## Cause

`.top-panel` spreads its children apart (`justify-content: space-between`,
`src/index.css`). Your own chart has stretching spacers after the switcher.
`ViewedChart.jsx` has three children only (title, a 20 px gap, switcher), so the
switcher is pushed to the right edge. Every chart viewed there is affected, not
only the official one.

## Change

One line in `src/components/ViewedChart.jsx`: the same stretching spacer after
`{selector}` that the own chart has.

## Test

One browser test, run on the local, shared and CSV builds: the switcher's left
edge on your own chart and on the official one is the same, on Roster and on
Free Agency. It fails before the change.

## Not changed

The switcher itself, what the bar offers while viewing, `.top-panel`'s style and
the other screens' bars. "Visible to" still shows only on your own chart.
