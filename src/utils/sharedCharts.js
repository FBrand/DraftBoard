/** Other people's charts and the official one, as a screen looks at them. */
import {
    OFFICIAL, accessPath, listedCharts, openChart, followChart, followChartList, readChart, hasOwnChart,
    chartVisibility, setChartVisibility, openDepthCharts, listOwnChart, CHART_STAGES,
} from '../data/depthChartStore';
import { repository } from '../data/repository';
import { whenIdentityKnown } from '../data/identityReady';
import { viewedSeason } from './seasons';
import { openBoards } from './boardRegistry';
import { voiceName, openPeople, ownerRevokedLocally, revokedOwnerIds } from './people';
import { isExpert } from './permissions';

export { OFFICIAL };

const season = () => viewedSeason()?.id ?? null;

/** One query per thing the rules let this person list (firestore.rules, chart_access). */
function listQueries() {
    const me = repository.identity();
    const list = [['v', 'public']];
    if (me) list.push(['o', me]);
    if (isExpert()) {
        list.push(['v', 'expert']);
        // A removed expert's private charts are every expert's to see, as boards are.
        revokedOwnerIds().forEach(id => list.push(['o', id]));
    }
    return list;
}

/** What can be looked at besides your own: official, then other people by name. */
export function chartChoices(stage) {
    const sid = season();
    const official = hasOwnChart(stage, sid, OFFICIAL) ? [{ id: OFFICIAL, name: 'Official' }] : [];
    const shown = listedCharts(stage, sid).filter(c => c.visibility === 'public'
        || (isExpert() && (c.visibility === 'expert' || ownerRevokedLocally(c.ownerId))));
    return official.concat(shown
        .map(c => ({ id: c.ownerId, name: voiceName(c.ownerId) ?? 'An expert' }))
        .sort((a, b) => a.name.localeCompare(b.name)));
}

export async function openChoices() {
    // The season first, or it is the list of no season that gets read.
    await openBoards();
    const sid = season();
    const path = accessPath(sid);
    await whenIdentityKnown();
    if (isExpert()) await openPeople();
    repository.adapter.queries?.(path, listQueries);
    // Who is asking may have changed since it was last read.
    repository.adapter.requery?.(path);
    await Promise.all([repository.reread(path), openDepthCharts(sid)]);
    // A chart saved before there was a list is added to it when its owner looks.
    if (isExpert()) CHART_STAGES.forEach(stage => listOwnChart(stage, sid));
}

export const followChoices = onChange => followChartList(season(), onChange);

export const myVisibility = stage => chartVisibility(stage, season());
export const setMyVisibility = (stage, visibility) => setChartVisibility(stage, season(), visibility);

/** Loads it, then keeps calling `onChart` with it (null if empty). Returns how to stop. */
export function watchChart(stage, scopeId, onChart, onError) {
    const sid = season();
    let stop = () => {}, left = false;
    const read = () => onChart(hasOwnChart(stage, sid, scopeId) ? readChart(stage, sid, scopeId) : null);
    openChart(stage, sid, scopeId).then(() => {
        if (left) return;
        stop = followChart(stage, sid, scopeId, read);
        read();
    }, (err) => { if (!left) onError(err); });
    return () => { left = true; stop(); };
}
