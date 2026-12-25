/** Loads the season's depth charts as far as the person at the screen can see them. */
import { openDepthCharts } from '../data/depthChartStore';
import { whenIdentityKnown } from '../data/identityReady';
import { openBoards } from './boardRegistry';
import { viewedSeason } from './seasons';
import { isShared } from './session';

/** False on a shared store where nobody could be named: only the official charts are in. */
export async function openMyCharts() {
    // The season first: asking for the chart of season null loads nothing.
    await openBoards();
    await openDepthCharts(viewedSeason()?.id ?? null);
    // Who is looking arrives later still, and a chart is filed under the person.
    const named = await whenIdentityKnown();
    await openDepthCharts(viewedSeason()?.id ?? null);
    return named || !isShared();
}
