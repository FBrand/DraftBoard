/**
 * One stage's depth chart in the store: the roster's and free agency's are kept,
 * followed, saved and published the same way.
 */
import { readChart, writeChart, hasChart, chartVersion, rowsPath, bandsPath, OFFICIAL } from '../data/depthChartStore';
import { repository } from '../data/repository';
import { viewedSeason } from './seasons';
import { canEdit } from './permissions';
import { createOfficialVersion } from './officialVersion';

/**
 * Stored shape version. Bump when the persisted shape changes in a way older
 * data can't satisfy, and add a step to `migrate`. Unversioned data is version 1.
 */
export const STATE_VERSION = 1;

function migrate(parsed) {
    const from = typeof parsed.version === 'number' ? parsed.version : 1;
    if (from > STATE_VERSION) return null; // written by a newer app — don't guess
    return { ...parsed, version: STATE_VERSION };
}

// Which season's copy of a stage. Read at call time, never cached: the answer
// changes when somebody switches season.
const seasonId = () => viewedSeason()?.id ?? null;

/**
 * @param {string} stage  the chart key
 * @param {object} [options]
 * @param {boolean} [options.isRoster]  it has a practice squad, and its reserve is injured reserve
 */
export function createChartState(stage, { isRoster = false } = {}) {
    /** Every collection a view of this chart reads: your own and the official one. */
    function paths() {
        const sid = seasonId();
        return [rowsPath, bandsPath].flatMap(path => [path(stage, sid), path(stage, sid, OFFICIAL)]);
    }

    /** What `followState` would watch now: it changes with the season and the person. */
    function followPath() {
        const sid = seasonId();
        return sid && repository.isLive() ? rowsPath(stage, sid) : null;
    }

    /**
     * Calls `onChange` whenever another device's write to this chart arrives. A
     * chart is two collections, so it follows both; the caller reads again.
     */
    function followState(onChange) {
        const sid = seasonId();
        if (!sid || !repository.isLive()) return () => {};
        const stops = [rowsPath(stage, sid), bandsPath(stage, sid)].map(path => repository.follow(path, onChange));
        return () => stops.forEach(stop => stop());
    }

    function hasSavedState() {
        try {
            return hasChart(stage, seasonId());
        } catch {
            return false;
        }
    }

    /** This person's chart, or null when there is none. */
    function loadState() {
        try {
            const sid = seasonId();
            if (hasChart(stage, sid)) return migrate({ version: STATE_VERSION, ...readChart(stage, sid) });
        } catch { /* unreadable is the same as absent */ }
        return null;
    }

    function saveState(state) {
        // An archived season is a record, not a workspace. Guarded here, the one
        // door every change goes through.
        if (!canEdit({ kind: 'stage' })) return;
        const sid = seasonId();
        // Without a season there is nowhere to file it: the next save has one.
        if (!sid) return;
        // Never over a chart this build cannot read: it came up empty, and
        // saving that back would lose the work.
        const stored = chartVersion(stage, sid);
        if (stored !== null && stored > STATE_VERSION) return;
        writeChart(stage, sid, { ...state, version: STATE_VERSION });
    }

    const official = createOfficialVersion({
        stage, seasonId, loadState, saveState, migrate, version: STATE_VERSION, isRoster,
    });

    return {
        ...official,
        paths,
        followPath,
        followState,
        hasSavedState,
        loadState,
        saveState,
        /** Guarded like every other write. */
        publishOfficial: state => (canEdit({ kind: 'stage', shared: true }) ? official.publishOfficial(state) : false),
    };
}
