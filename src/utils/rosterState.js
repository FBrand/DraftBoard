/**
 * Roster state management + CSV import/export.
 * Stored in localStorage under key 'rosterState'.
 */
import { canonicalPosition, rowsFor } from './positionTaxonomy';
import { createChartState, STATE_VERSION } from './chartState';
import { byId } from './playerRegistry';

// Reasonable 53-man slot defaults by major position
const DEFAULT_SLOTS53 = {
    QB: 2, WR: 3, RB: 3, FB: 1, TE: 2,
    LT: 2, LG: 2, C: 2, RG: 2, RT: 2, OL: 2,
    DE: 2, DT: 2, NT: 1, EDGE: 2,
    OLB: 2, ILB: 2, LB: 3, MLB: 2,
    CB: 4, NB: 1, S: 3, SS: 2, FS: 2,
    P: 1, K: 1, LS: 1,
};

export function slots53ForPos(posId) {
    if (DEFAULT_SLOTS53[posId] != null) return DEFAULT_SLOTS53[posId];
    const major = posId.split('.')[0];
    return DEFAULT_SLOTS53[major] ?? 2;
}

/** A slot's man by his name as it is now; what the slot holds, where there is no record. */
export const slotName = (id, stored) => (id && byId(id)?.name) || stored;

export const SPECIALIST_IDS = ['P', 'K', 'LS'];

/** The kicker, punter or long snapper spot a position means, or null. One man each, apart from the rows. */
export function specialistSpot(position) {
    const up = String(position ?? '').trim().toUpperCase();
    const id = { PT: 'P', PK: 'K' }[up] ?? up;
    return SPECIALIST_IDS.includes(id) ? id : null;
}

/** What a sign form's dropdown offers: the chart's rows, then the three spots. */
export const formRows = ({ offense, defense }) =>
    [...offense, ...defense, ...SPECIALIST_IDS.map(id => ({ id, label: id }))];

export const POS_TRANSLATIONS = {
    'WR.Z': 'Z-Reciever',
    'WR.X': 'X-Reciever',
    'WR.S': 'Slot',
    //'LT': 'Left Tackle',
    //'LG': 'Left Guard',
    //'C': 'Center',
    //'RG': 'Right Guard',
    //'RT': 'Right Tackle',
    //'TE': 'Tight End',
    //'QB': 'Quarterback',
    //'RB': 'Running Back',
    //'LDE': 'Left End',
    //'RDE': 'Right End',
    'DT.3T': '3-Tech',
    'DT.1T': '1-Tech',
    //'LB.W': 'Will LB',
    //'LB.M': 'Mike LB',
    //'LB.S': 'Sam LB',
    //'CB': 'Cornerback',
    'CB.N': 'Nickel',
    //'S.F': 'Free Safety',
    //'S.S': 'Strong Safety',
    //'PT': 'Punter',
    //'PK': 'Kicker',
    //'LS': 'Long Snapper'
};


const chart = createChartState('rosterState', { isRoster: true });
export const {
    paths, followPath, followState, loadState, saveState,
    loadOfficial, isOwn, officialStamp, publishOfficial, adoptOfficial, fillFromOfficial, countDisplaced,
} = chart;
export { STATE_VERSION };
export { canPublish } from './officialVersion';

// ---------------------------------------------------------------------------
// Slot helpers
// ---------------------------------------------------------------------------
/**
 * A depth-chart slot.
 *
 * `name` is the plain player name — the identity everything else matches on.
 * `arrival` is how he got to this team ("24/1", "FA", "UDFA"), which the
 * import file writes into the name and this splits back out. It is kept on the
 * slot rather than on the player because it describes a roster, not a person:
 * the same player arrives at different clubs by different routes.
 *
 * @param {string} name
 * @param {import('../data/types').Slot['zone']} [zone]
 * @param {string|null} [arrival]
 * @param {string|null} [playerId] who he is, when the caller already knows
 * @returns {import('../data/types').Slot|null}
 */
export function makeSlot(name, zone = '53', arrival = null, playerId = null) {
    if (!name) return null;
    const slot = { name, zone };
    if (arrival) slot.arrival = arrival;
    if (playerId) slot.playerId = playerId;
    return slot;
}

/**
 * The arrival a player keeps when he comes off injured reserve.
 *
 * "IR" as an arrival only ever meant the file had nothing else to say about
 * him — it is a status wearing an arrival's clothes — and once he is healthy
 * it is simply wrong. Every other arrival is a fact about how he got here: a
 * free agent who got hurt is still a free agent, and keeps his tag through IR
 * and back out again.
 */
export function clearInjuryArrival(arrival) {
    return arrival === 'IR' ? null : (arrival ?? null);
}

/**
 * Removes a position row, and keeps whoever was standing in it: they go to Cuts.
 * The slots move, not their names, so how a player arrived is not lost.
 */
export function deletePositionRow(state, phase, posId) {
    const occupants = (state.depthChart[posId] ?? []).filter(Boolean);
    const depthChart = { ...state.depthChart };
    delete depthChart[posId];

    return {
        ...state,
        depthChart,
        cuts: [...(state.cuts ?? []), ...occupants],
        positionConfig: {
            ...state.positionConfig,
            [phase]: (state.positionConfig[phase] ?? []).filter(x => x.id !== posId),
        },
    };
}

export function defaultState() {
    const depthChart = {};
    SPECIALIST_IDS.forEach(id => { depthChart[id] = []; });
    return {
        positionConfig: { offense: [], defense: [] },
        depthChart,
        reserve: [],
        cuts: [],
    };
}

// ---------------------------------------------------------------------------
// CSV Import
// ---------------------------------------------------------------------------

/**
 * The row ids a position may go to, in groups, best first: the rows that are its
 * own, its family's, then a compatible position's. Empty when the chart has
 * nowhere for it.
 *
 * The row named comes first, as free agency files a man under one; then the other
 * rows the position tables tick for it (OT: LT and RT), then its family's (a
 * nose tackle at the 3-tech). Only where the chart offers none of these does the
 * major position (the part before the dot) count.
 */
export function rowsByPreference(declaredPos, positionConfig) {
    const all = [...positionConfig.offense, ...positionConfig.defense];
    const ids = wanted => all.filter(wanted).map(p => p.id);
    const among = labels => ids(p => labels.includes(p.label));

    const exact = ids(p => p.label === declaredPos);
    const kin = among(rowsFor(declaredPos, { own: true })).filter(id => !exact.includes(id));
    const major = canonicalPosition(declaredPos).split('.')[0];
    const family = among(rowsFor(major, { own: true })).filter(id => !exact.includes(id) && !kin.includes(id));
    const compatible = among(rowsFor(declaredPos)).filter(id => ![exact, kin, family].some(g => g.includes(id)));
    const groups = [exact, kin, family, compatible].filter(g => g.length);
    if (groups.length) return groups;

    const prefix = String(declaredPos).split('.')[0];
    const loose = ids(p => p.label.split('.')[0] === prefix);
    return loose.length ? [loose] : [];
}

/** The row a player signed by hand goes to: the emptiest of his best group, or null. */
export function resolvePosition(declaredPos, positionConfig, depthChart) {
    const [best] = rowsByPreference(declaredPos, positionConfig);
    if (!best) return null;
    const held = id => (depthChart[id] ?? []).filter(Boolean).length;
    return [...best].sort((a, b) => held(a) - held(b))[0];
}

// ---------------------------------------------------------------------------
// Scraper Helpers
// ---------------------------------------------------------------------------

const POS_MAPPING = {
    "LWR": "WR.Z", "RWR": "WR.X", "SWR": "WR.S",
    "LDT": "DT.3T", "RDT": "DT.1T",
    "MLB": "LB.M", "WLB": "LB.W", "SLB": "LB.S",
    "LCB": "CB.L", "RCB": "CB.R", "NB": "CB.N",
    "FS": "S.F", "SS": "S.S",
    "PT": "P", "PK": "K",
};

/**
 * Enhanced player cleaning with status metadata.
 */
function cleanPlayerNameWithStatus(el) {
    if (!el) return null;
    const raw = el.textContent.trim();
    if (!raw) return null;

    let tag = '';
    const className = el.className || '';

    if (className.includes('lc_aqua')) tag = "UDFA";
    else if (className.includes('lc_gold')) tag = "FA";
    else if (className.includes('lc_red')) tag = "IR";
    else if (className.includes('lc_purple')) {
        const roundMatch = raw.match(/2\d\/(\d)/);
        tag = roundMatch ? roundMatch[1] : "RP";
    }

    if (!tag) {
        if (raw.includes("CF26")) tag = "UDFA";
        const roundMatch = raw.match(/\d{2}\/(\d)/);
        if (roundMatch) tag = roundMatch[0];
    }

    let name = raw.replace(/\s+\S*\d{2,}.*$/, '').trim();
    name = name.replace(/[PUT]\/[a-zA-Z]+$/, '').trim();

    if (name.includes(",")) {
        const parts = name.split(",");
        const last = parts[0];
        const first = parts.slice(1).join(",").trim();
        if (first) name = `${first} ${last.trim()}`;
    }
    return tag ? `${name}:${tag}` : name;
}

// Ourlads' IR/PUP table has a different shape from the other four: the row
// label is a status ("IR"/"PUP"), not a position, and each player's own
// position is instead appended as a trailing code in the name cell itself
// (e.g. "Holiday, Jimmy WR", "Norman-Lott, Omarr DT^") — cleanPlayerNameWithStatus's
// suffix-stripping regexes only match digit-bearing draft-status tokens, so
// reusing it here would leave the position stuck between first and last name
// ("Jimmy WR Holiday"). Strip it first, then apply the same Last, First swap.
function cleanIRPlayerName(el) {
    if (!el) return null;
    let raw = el.textContent.trim();
    if (!raw) return null;
    raw = raw.replace(/\s+[A-Z]{1,3}\^?$/, '').trim();
    if (raw.includes(',')) {
        const [last, ...rest] = raw.split(',');
        const first = rest.join(',').trim();
        if (first) return `${first} ${last.trim()}`;
    }
    return raw;
}

export function parseHTMLToRoster(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const allTables = Array.from(doc.querySelectorAll('table.table-bordered'));
    // Offense, Defense, Specialists, Practice Squad, IR/PUP — in that order
    // on Ourlads' depth chart pages. Only the first 3 were parsed previously;
    // PS/IR data had to be entered by hand as a result (see project memory:
    // this was a known scraper coverage gap, not a design choice).
    const tables = allTables.filter(t => t.rows[0]?.cells.length >= 3).slice(0, 5);
    const [psTable, irTable] = [tables[3], tables[4]];

    // Use an accumulator to merge positions
    const mergedData = { O: {}, D: {}, S: {} };

    tables.slice(0, 3).forEach((table, tableIdx) => {
        const phaseLabel = tableIdx === 0 ? 'O' : (tableIdx === 1 ? 'D' : 'S');
        const rows = Array.from(table.querySelectorAll('tr')).slice(1);

        rows.forEach(row => {
            const cells = Array.from(row.querySelectorAll('td'));
            if (cells.length < 3) return;

            const rawPos = cells[0].textContent.trim();
            if (!rawPos || ["Offense", "Defense", "Special Teams", "H", "KO", "PR", "KR"].includes(rawPos)) return;

            const players = [];
            for (let i = 2; i < cells.length; i += 2) {
                const playerLink = cells[i].querySelector('a');
                const nameWithStatus = cleanPlayerNameWithStatus(playerLink || cells[i]);
                if (nameWithStatus) players.push(nameWithStatus);
            }
            if (players.length === 0) return;

            const pos = POS_MAPPING[rawPos] || rawPos;

            if (!mergedData[phaseLabel][pos]) mergedData[phaseLabel][pos] = [];
            mergedData[phaseLabel][pos].push(...players);
        });
    });

    const offense = [], defense = [], depthChart = {};

    ['O', 'D', 'S'].forEach(phase => {
        Object.entries(mergedData[phase]).forEach(([pos, players]) => {
            if (phase === 'S' && SPECIALIST_IDS.includes(pos)) {
                depthChart[pos] = [makeSlot(players[0], '53')];
                return;
            }

            const slots = { "TE": 4, "QB": 3, "RB": 4, "LB.M": 3, "K": 1, "P": 1, "LS": 1 }[pos] || 2;
            const rowId = `${phase}-${pos}-0`; // We only have one merged row now

            const parsed = [];
            players.forEach((name, i) => {
                if (i < slots) {
                    parsed[i] = makeSlot(name, '53');
                } else {
                    const resIdx = slots + 3 + (i - slots);
                    parsed[resIdx] = makeSlot(name, 'r');
                }
            });

            depthChart[rowId] = parsed;
            const chip = { id: rowId, label: pos, slots53: slots };
            if (phase === 'O') offense.push(chip);
            else if (phase === 'D') defense.push(chip);
        });
    });

    // Practice Squad — one player per generic position code, resolved against
    // the specific starter rows just built (e.g. a bare "WR" entry can land
    // in WR.Z/WR.X/WR.S; resolvePosition prefers whichever sibling row has
    // the fewest players so far, so repeated generic codes spread across
    // siblings rather than piling onto one). Ourlads' PS table uses a few
    // codes ("OT", "OG", "ED") that don't correspond to any specific starter
    // label at all — those get their own new row rather than being silently
    // dropped, which is what happened before this table was parsed at all.
    if (psTable) {
        const rows = Array.from(psTable.querySelectorAll('tr')).slice(1);
        rows.forEach(row => {
            const cells = Array.from(row.querySelectorAll('td'));
            if (cells.length < 3) return;
            const rawPos = cells[0].textContent.trim();
            if (!rawPos) return;
            const playerLink = cells[2]?.querySelector('a');
            const name = cleanPlayerNameWithStatus(playerLink || cells[2]);
            if (!name) return;

            let rowId = resolvePosition(rawPos, { offense, defense }, depthChart);
            if (!rowId) {
                const isDefense = ['ED', 'DT', 'DE', 'LB', 'CB', 'S', 'NT'].includes(rawPos);
                rowId = `${isDefense ? 'D' : 'O'}-${rawPos}-0`; // matches the seed reader's `${phase}-${pos}-0` id convention
                if (!depthChart[rowId]) {
                    (isDefense ? defense : offense).push({ id: rowId, label: rawPos, slots53: slots53ForPos(rawPos) });
                    depthChart[rowId] = [];
                }
            }

            const limit53 = [...offense, ...defense].find(p => p.id === rowId)?.slots53 ?? 2;
            const arr = depthChart[rowId] = depthChart[rowId] ?? [];
            const psCount = arr.filter(s => s?.zone === 'ps').length;
            arr[limit53 + psCount] = makeSlot(name, 'ps');
        });
    }

    // IR/PUP — flat name list, no position tracking, matching the app's
    // existing IR model (state.reserve is just player names, see performMove
    // in RosterView.jsx). Row label here is a status ("IR"/"PUP"), not a
    // position, so unlike every other table there's nothing to resolve.
    const reserve = [];
    if (irTable) {
        const rows = Array.from(irTable.querySelectorAll('tr')).slice(1);
        rows.forEach(row => {
            const cells = Array.from(row.querySelectorAll('td'));
            for (let i = 2; i < cells.length; i += 2) {
                const playerLink = cells[i].querySelector('a');
                const name = cleanIRPlayerName(playerLink || cells[i]);
                if (name) reserve.push(name);
            }
        });
    }

    return { positionConfig: { offense, defense }, depthChart, reserve, cuts: [] };
}

// Roster auto-fetch is a pluggable adapter: the module is discovered via
// import.meta.glob, so the app builds and runs fine with it absent — it does not
// exist yet. The previous hardcoded fetch here pulled directly
// from ourlads.com via a public CORS proxy — dropped because Ourlads' Terms
// explicitly prohibit automated access/reproduction of their depth charts
// (see project memory: project_ourlads_scraping_legal_risk). An adapter
// backed by a licensed/authorized source can be dropped in at the path below
// without touching this file again; must implement `fetchRosterHTML(): Promise<string>`
// returning HTML in the same shape parseHTMLToRoster() already parses.
// import.meta.glob() requires a literal string argument — Vite parses it
// statically at build time, not at runtime — so the path can't be shared
// via a variable and has to be repeated.
export function hasRosterSourceAdapter() {
    const modules = import.meta.glob('../services/RosterSourceAdapter.js');
    return Object.keys(modules).length > 0;
}

export async function fetchAdapterRoster() {
    const modules = import.meta.glob('../services/RosterSourceAdapter.js');
    const modulePath = '../services/RosterSourceAdapter.js';
    if (!modules[modulePath]) {
        throw new Error('No roster source adapter configured');
    }
    const mod = await modules[modulePath]();
    const adapter = new mod.RosterSourceAdapter();
    const html = await adapter.fetchRosterHTML();
    if (!html) throw new Error('Adapter returned no data');
    return parseHTMLToRoster(html);
}

// fetchSeasonStartStructure() and fetchLocalRoster() were here. Both fetched a
// shipped CSV, which the build no longer carries: a roster comes from the
// snapshot the seeder built, or from a file somebody imports.
