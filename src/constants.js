/**
 * Central configuration for the Draft Board.
 * Change these values to re-brand the board for a different team.
 */

/**
 * How many picks each round has.
 *
 * A round cannot be divided out of a pick number: compensatory picks make the
 * rounds uneven from the third on, so `ceil(pick / 32)` is wrong for most of
 * a draft. Stated as counts rather than cumulative boundaries because counts
 * are what a draft order is published as, and what somebody would type in.
 *
 * These are the ACTUAL 2026 order, taken from the completed draft rather than
 * assumed — a generic [32, 32, 38, 37, 38, 39, 41] was wrong from the third
 * round on and would have called pick 101 a third-rounder. They move every
 * year as compensatory picks are awarded, so experts set them in Settings; see
 * appSettings.getRoundSizes().
 */
export const DEFAULT_ROUND_SIZES = [32, 32, 36, 40, 41, 35, 41];

export const TEAM_CONFIG = {
    name: "Kansas City Chiefs",
    nickname: "Chiefs",
    abbreviation: "KC",
    primaryColor: "#E31837",
    secondaryColor: "#FFB81C",
};
