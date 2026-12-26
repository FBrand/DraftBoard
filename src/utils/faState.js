/**
 * Free Agency candidate pool state. Deliberately the SAME shape as
 * rosterState.js ({positionConfig, depthChart, reserve, cuts}) — slots here
 * hold candidates being considered for a need, not signed players — so it
 * can render through the identical DepthChartGrid with zero shape
 * translation, and reuses rosterState's defaultState/makeSlot directly
 * rather than duplicating them.
 *
 * This is a needs-and-candidates snapshot tool, not a signing tracker: no
 * timestamps, no deal terms, no event log.
 */
import { defaultState } from './rosterState';
import { createChartState, STATE_VERSION } from './chartState';

const chart = createChartState('fa_state_v1');
export const {
    paths, followPath, followState, hasSavedState, saveState,
    loadOfficial, isOwn, officialStamp, publishOfficial, adoptOfficial, fillFromOfficial, countDisplaced,
} = chart;
export { STATE_VERSION };

/** This person's candidate board; an empty one when there is none. */
export const loadState = () => chart.loadState() ?? defaultState();

/**
 * Read-only against Roster's real depth chart — never writes to it, and
 * takes rosterSnapshot as a parameter (rosterState.loadState()'s result)
 * rather than reading it internally, so it's pure and easy to test. Keyed
 * by label, not row id, since FA's own positionConfig rows are separate
 * from Roster's and won't share ids.
 *
 * Measure the board you are STANDING ON. This used to be handed Roster's
 * depth chart, which sounds right — needs are holes in your roster — and is
 * wrong by the calendar: free agency happens before the draft, and Roster
 * holds the roster the draft produced. So Kansas City's two open corner
 * slots read as filled, because Delane and Canady were sitting in them
 * months early, and a view called "needs" reported none. Anything the draft
 * has not happened yet cannot know about.
 */
export function computePositionNeed(snapshot) {
    const needs = {};
    if (!snapshot) return needs;
    const { positionConfig, depthChart } = snapshot;
    [...(positionConfig?.offense ?? []), ...(positionConfig?.defense ?? [])].forEach(p => {
        const slots = depthChart?.[p.id] ?? [];
        // Math.max(undefined, 1) is NaN, and NaN reaches the screen as
        // "still need NaN". A row is allowed to arrive without a target — an
        // import that omitted the column, a shape written by an older build —
        // and the honest reading of that is one slot, not nonsense.
        const s53 = Math.max(Number(p.slots53) || 0, 1);
        const filled = slots.slice(0, s53).filter(Boolean).length;
        needs[p.label] = { filled, target: s53, stillNeed: Math.max(0, s53 - filled) };
    });
    return needs;
}
