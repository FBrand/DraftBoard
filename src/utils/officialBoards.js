/**
 * A new season's official boards: free agency as the official roster left it,
 * and the roster with the same rows and nobody in them (SPEC §5).
 *
 * Only a maintainer may write an official chart, so the rollover takes each
 * role, writes, and gives it back, waiting for the store at every step. Where
 * the store does not answer, nothing is released: no half-written board is
 * handed over.
 */
import { OFFICIAL, bandsPath, hasChart, readChart, rowsPath, writeChart } from '../data/depthChartStore';
import { MAINTAINERS, claim, holderOf, iHold, release, roleId } from '../data/holding';
import { emptied } from './seasonInit';
import { repository } from '../data/repository';

const PATIENCE_MS = 8000;

/** True once `start`'s callback has been called, false if that takes too long. */
const answered = start => new Promise((resolve) => {
    const late = setTimeout(() => resolve(false), PATIENCE_MS);
    const done = () => { clearTimeout(late); resolve(true); };
    if (start(done) === false) { clearTimeout(late); resolve(false); }
});

/** The same, for everything written to these collections having landed. */
const landed = paths => answered((done) => {
    let stop = null, over = false;
    const check = () => {
        if (over || !repository.isLanded(paths)) return;
        over = true;
        stop?.();
        done();
    };
    stop = repository.onSyncChange(check);
    if (over) stop();
});

async function lay(stage, seasonId, chart) {
    const paths = [rowsPath(stage, seasonId, OFFICIAL), bandsPath(stage, seasonId, OFFICIAL)];
    const role = roleId(seasonId, stage);
    if (hasChart(stage, seasonId, OFFICIAL) || holderOf(MAINTAINERS, role)) return;
    if (!await answered(done => claim(MAINTAINERS, role, done))) return;

    await repository.reread(MAINTAINERS);
    if (!iHold(MAINTAINERS, role)) return;
    // Somebody may have laid it and let go since it was last read.
    await Promise.all(paths.map(path => repository.reread(path)));
    if (paths.some(path => repository.loadFailed(path))) return;

    if (!hasChart(stage, seasonId, OFFICIAL)) {
        writeChart(stage, seasonId, chart, OFFICIAL);
        if (!await landed(paths)) return;
    }
    await answered(done => release(MAINTAINERS, role, done));
}

export async function createOfficialBoards(seasonId, fromId) {
    if (!fromId || !hasChart('rosterState', fromId, OFFICIAL)) return;
    const roster = readChart('rosterState', fromId, OFFICIAL);
    await repository.reread(MAINTAINERS);
    await lay('fa_state_v1', seasonId, roster);
    await lay('rosterState', seasonId, emptied(roster));
}
