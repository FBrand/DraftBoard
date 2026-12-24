/**
 * The roster and free agency file: one line per player, in depth order. Which
 * rows the chart has, and how many spots, stay as set up in the app.
 */
import { csvField, parseCsvLine } from './csvUtils';
import { splitRecords } from './boardCsv';

export const ROSTER_COLUMNS = [
    'id', 'name', 'position', 'school', 'spot', 'zone', 'arrival',
    'previousTeam', 'draftYear', 'draftRound', 'matrixTotal', 'matrixPosition',
];

const SPECIAL = ['P', 'K', 'LS'];
const PS_SPOTS = 3;
// The word in the file, by the slot's own zone.
const ZONE_WORDS = { 53: '53', ps: 'PS', r: 'reserve', ir: 'IR', cut: 'cut' };
const zoneOf = word => Object.keys(ZONE_WORDS)
    .find(z => ZONE_WORDS[z].toLowerCase() === String(word).trim().toLowerCase()) ?? '53';

const rowsOf = layout => [...(layout.offense ?? []), ...(layout.defense ?? [])];

/** @returns rows with every column as a string, `zone` as the slot's own. */
export function parseRosterList(text) {
    const records = splitRecords(String(text ?? '').split(/\r?\n/))
        .filter(r => r.trim() && !r.trim().startsWith('#'));
    const header = records.length ? parseCsvLine(records[0]).map(h => h.trim().toLowerCase()) : [];
    const named = header.includes('name');
    // The old one-row-per-position layout, which would read as nonsense.
    if (!named && header.includes('phase')) return [];
    // Without a header somebody typed it, and nobody types ids.
    const columns = named
        ? header.map(h => ROSTER_COLUMNS.find(c => c.toLowerCase() === h) ?? h)
        : ROSTER_COLUMNS.filter(c => c !== 'id');

    return records.slice(named ? 1 : 0).map(record => {
        const cells = parseCsvLine(record);
        const row = Object.fromEntries(columns.map((c, i) => [c, String(cells[i] ?? '').trim()]));
        ROSTER_COLUMNS.forEach(c => { row[c] ??= ''; });
        return { ...row, id: row.id || null, zone: zoneOf(row.zone) };
    }).filter(r => r.name);
}

/** @param {(id: string) => object|null} recordOf the player behind a slot */
export function formatRosterList(state, recordOf) {
    const lines = [ROSTER_COLUMNS.join(',')];
    const add = (slot, spot, zone) => {
        if (!slot) return;
        const s = typeof slot === 'string' ? { name: slot } : slot;
        const p = (s.playerId && recordOf(s.playerId)) || {};
        const row = {
            id: s.playerId, name: p.name ?? s.name, position: p.position, school: p.school,
            spot, zone: ZONE_WORDS[zone ?? s.zone ?? '53'], arrival: s.arrival,
            previousTeam: p.previousTeam, draftYear: p.draftYear, draftRound: p.draftRound,
            matrixTotal: p.athleticMatrixTotal, matrixPosition: p.athleticMatrixPosition,
        };
        lines.push(ROSTER_COLUMNS.map(c => csvField(row[c] ?? '')).join(','));
    };

    rowsOf(state.positionConfig).forEach(row => (state.depthChart[row.id] ?? []).forEach(s => add(s, row.label)));
    SPECIAL.forEach(id => add(state.depthChart[id]?.[0], id));
    (state.reserve ?? []).forEach(s => add(s, '', 'ir'));
    (state.cuts ?? []).forEach(s => add(s, '', 'cut'));
    return `${lines.join('\n')}\n`;
}

/** The first free index from `from` up to `to`, or -1. */
const free = (slots, from, to) => {
    for (let i = from; i < to; i++) if (!slots[i]) return i;
    return -1;
};

/**
 * The chart `rows` make on this layout. A line whose spot the chart does not
 * have goes to cuts, so nobody is lost.
 *
 * @param {object} layout positionConfig
 * @param {Array<{slot: object, spot: string}>} players in depth order
 */
export function placeRoster(layout, players) {
    const depthChart = Object.fromEntries(SPECIAL.map(id => [id, []]));
    rowsOf(layout).forEach(row => { depthChart[row.id] = []; });
    const reserve = [];
    const cuts = [];

    players.forEach(({ slot, spot }) => {
        const { zone } = slot;
        if (zone === 'ir') { reserve.push(slot); return; }
        if (zone === 'cut') { cuts.push(slot); return; }

        const label = String(spot ?? '').trim().toUpperCase();
        if (SPECIAL.includes(label) && !depthChart[label].length) { depthChart[label] = [slot]; return; }

        // Two rows may carry one label; they fill in order.
        const rows = rowsOf(layout).filter(r => r.label.toUpperCase() === label);
        if (!rows.length) { cuts.push({ ...slot, zone: 'cut' }); return; }

        const band = row => {
            const held = depthChart[row.id];
            if (zone === 'ps') return free(held, row.slots53, row.slots53 + PS_SPOTS);
            return zone === '53' ? free(held, 0, row.slots53) : -1;
        };
        const row = rows.find(r => band(r) >= 0);
        if (row) { depthChart[row.id][band(row)] = slot; return; }

        // Its band is full, or it is a reserve: the end of the first such row.
        const first = depthChart[rows[0].id];
        let at = rows[0].slots53 + PS_SPOTS;
        while (first[at]) at += 1;
        first[at] = { ...slot, zone: 'r' };
    });

    return { positionConfig: layout, depthChart, reserve, cuts };
}
