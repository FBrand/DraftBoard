/**
 * A seeded depth chart: its players from the roster file, one per line, and its
 * position rows and spot counts from depth_chart_rows.json.
 */
import { readFileSync } from 'node:fs';
import { parseRosterList, placeRoster } from '../../src/utils/rosterList.js';
import { parseAcquisition } from '../../src/utils/draftPhase.js';
import { getSessionTeam, draftYear } from '../../src/utils/appSettings.js';
import { resolveAll, setFactsMany } from '../../src/utils/playerRegistry.js';
import { makeSlot } from '../../src/utils/rosterState.js';

const seed = file => readFileSync(new URL(`../../seed-data/${file}`, import.meta.url), 'utf8');

/** `name` is the roster file without its extension. */
export function readSeedChart(name) {
    const rows = parseRosterList(seed(`${name}.csv`));
    const layout = JSON.parse(seed('depth_chart_rows.json'))[name];
    resolveAll(rows.map(r => ({ id: r.id, name: r.name, position: r.position, school: r.school })));
    // Being on the chart is playing for the team; the arrival says how he got into the league.
    const team = getSessionTeam();
    setFactsMany(rows.map(r => ({
        id: r.id,
        patch: { team, ...(r.arrival ? parseAcquisition(`x:${r.arrival}`, draftYear()).facts : {}) },
    })));
    return placeRoster(layout, rows.map(r => ({ spot: r.spot, slot: makeSlot(r.name, r.zone, r.arrival || null, r.id) })));
}
