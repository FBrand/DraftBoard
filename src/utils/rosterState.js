/**
 * Roster state management + CSV import/export.
 * Stored in localStorage under key 'rosterState'.
 */
import { readChart, writeChart, hasChart, chartVersion, rowsPath, bandsPath } from '../data/depthChartStore';
import { repository } from '../data/repository';
import { viewedSeason } from './boardRegistry';
import { canEdit } from './permissions';

// Which season's copy of this stage. Read at call time, never cached: the
// answer changes when somebody switches season, and a stage holding the
// previous answer would write one season's work into another's key.
const seasonId = () => viewedSeason()?.id ?? null;
import { resolveAll } from './playerRegistry';
import { rowsFor } from './positionTaxonomy';
import { createOfficialVersion } from './officialVersion';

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

export const SPECIALIST_IDS = ['P', 'K', 'LS'];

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


const STORAGE_KEY = 'rosterState';

/**
 * Notifies `onChange` whenever another device's write to this season's roster
 * reaches this browser — an expert editing the same roster from a second
 * device, or a co-owner making a change of their own. A chart is two
 * collections (rows, bands), not one, so this follows both and fires once per
 * underlying snapshot; the caller re-reads with `loadState()` rather than
 * being handed a value directly, same as the store's other callers do.
 *
 * A no-op, returning a no-op unsubscribe, when there's no live season to
 * follow or the backend isn't a shared one — matching `repository.isLive()`'s
 * use elsewhere as the local-build/no-Firebase guard.
 */
/** What `followState` would watch now: it changes with the season and the person. */
export function followPath() {
    const sid = seasonId();
    return sid && repository.isLive() ? rowsPath(STORAGE_KEY, sid) : null;
}

export function followState(onChange) {
    const sid = seasonId();
    if (!sid || !repository.isLive()) return () => {};
    const unsubRows = repository.follow(rowsPath(STORAGE_KEY, sid), onChange);
    const unsubBands = repository.follow(bandsPath(STORAGE_KEY, sid), onChange);
    return () => { unsubRows(); unsubBands(); };
}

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
 */
/**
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
 * Removes a position row, and keeps whoever was standing in it.
 *
 * Deleting a row used to drop it from positionConfig alone, which orphaned its
 * occupants: not rendered anywhere, not removed from state either, just gone
 * from the screen. They go to Cuts instead — the same never-truly-lose-a-player
 * net that IR and Cuts already are.
 *
 * The SLOTS move, not their names. A slot carries how the player arrived, and
 * rebuilding him from a name downstream turns a free agent back into a plain
 * veteran.
 */
/**
 * The first place a player can stand in a position row: 53-man, then the
 * practice squad, then the reserves behind it. One ladder, used by signing
 * somebody and by bringing somebody back off injured reserve, so the two
 * cannot disagree about where a new arrival goes.
 */
export function firstFreeSlot(slots, limit53) {
    const arr = slots ?? [];
    const limit = Math.max(1, limit53 ?? 2);

    for (let i = 0; i < limit; i += 1) if (!arr[i]) return { index: i, zone: '53', label: '53-man' };
    for (let i = limit; i < limit + 3; i += 1) if (!arr[i]) return { index: i, zone: 'ps', label: 'practice squad' };

    let i = limit + 3;
    while (arr[i]) i += 1;
    return { index: i, zone: 'r', label: 'reserve' };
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
// Persistence
// ---------------------------------------------------------------------------
/**
 * Stored shape version. Bump when the persisted shape changes in a way older
 * data can't satisfy, and add a step to `migrate` — without this there was no
 * way to tell an old shape from a current one, so a stale blob was simply
 * trusted and rendered wrong.
 *
 * Version 1 is the shape that already existed; unversioned data is treated as
 * version 1 rather than discarded, since that is exactly what it is.
 */
export const STATE_VERSION = 1;

/**
 * Gives every slot the id of the man standing in it.
 *
 * Slots carried a NAME and nothing else, so anything asking "who is this"
 * fuzzy-matched on every read, and asking "is this player referenced" — which
 * is what a prune rule needs — ran through the matcher too. A false negative
 * there does not mislabel a card, it deletes somebody who IS referenced.
 *
 * NEVER creates a record. `create: false` is the whole safety of doing this
 * during a load: if the registry has not loaded yet, every lookup returns null
 * and the slots stay as they were, to be stamped on a later pass. Resolving
 * with creation here is precisely how the roster import once minted a
 * duplicate for every player it read.
 */
export function stampPlayerIds(chart) {
    if (!chart || typeof chart !== 'object') return chart;

    // ONE resolveAll for the whole chart. resolve() is resolveAll([x]) and
    // rebuilds a name index over every record in the registry each time it is
    // called — stamping ninety slots one at a time rebuilt it ninety times,
    // synchronously, on the save path, and an import visibly stopped
    // finishing. Same trap the roster import hit before: per-player calls that
    // each pay for the whole collection.
    const pending = [];
    Object.entries(chart).forEach(([rowId, slots]) => {
        if (!Array.isArray(slots)) return;
        slots.forEach((slot, i) => {
            if (slot?.name && !slot.playerId) pending.push({ rowId, i, name: slot.name });
        });
    });
    if (!pending.length) return chart;

    const ids = resolveAll(pending.map(x => ({ name: x.name })), { create: false });
    const found = new Map();
    pending.forEach((x, n) => { if (ids[n]) found.set(`${x.rowId}:${x.i}`, ids[n]); });
    if (!found.size) return chart;

    // Anything that is not a row of slots is passed through untouched. An
    // earlier version turned an absent row into an empty array, and the grid
    // renders a trailing empty slot from that.
    const out = {};
    Object.entries(chart).forEach(([rowId, slots]) => {
        if (!Array.isArray(slots)) { out[rowId] = slots; return; }
        let rowTouched = false;
        const next = slots.map((slot, i) => {
            const id = found.get(`${rowId}:${i}`);
            if (!id) return slot;
            rowTouched = true;
            return { ...slot, playerId: id };
        });
        out[rowId] = rowTouched ? next : slots;
    });
    return out;
}


function migrate(parsed) {
    const from = typeof parsed.version === 'number' ? parsed.version : 1;
    if (from > STATE_VERSION) return null; // written by a newer app — don't guess
    return { ...parsed, version: STATE_VERSION };
}

export function loadState() {
    try {
        const sid = seasonId();
        // Rows as documents — see data/depthChartStore.js. The blob is the
        // older shape and is read once, written out as rows, and dropped.
        if (hasChart(STORAGE_KEY, sid)) return migrate({ version: STATE_VERSION, ...readChart(STORAGE_KEY, sid) });

    } catch { /* ignore */ }
    return null;
}

export function saveState(state) {
    // An archived season is a record, not a workspace. Guarded HERE rather than
    // on each control, because one forgotten button is all it takes and this is
    // the single door every change goes through.
    if (!canEdit({ kind: 'stage' })) return;
    // Stamped here rather than trusted from the caller: an import and the stage
    // sync both build a state without one, and a chart with no version is a
    // chart a later build cannot tell apart from its own.
    // Never write over a chart this build cannot read. migrate() refuses a
    // NEWER shape rather than guess at it, and the stage then comes up empty —
    // saving that empty stage back is how "don't guess" turns into losing the
    // work outright. Refusing is the honest end of the same decision.
    // A chart belongs to a season. Without one there is nowhere to file it,
    // and `rowsPath` falls back to `seasons/_/charts/...` — a season that
    // exists nowhere, invisible to the stage that wrote it and to everything
    // else. Measured against Firestore: the roster was filed under `_` on
    // every boot, because the seasons had not arrived when the view first
    // saved. Refusing is right — the season arrives a moment later, and the
    // next save has somewhere to go.
    if (!seasonId()) return;
    const stored = chartVersion(STORAGE_KEY, seasonId());
    if (stored !== null && stored > STATE_VERSION) return;

    // Stamped on the way OUT rather than the way in. Doing it in loadState
    // wrote nothing — the ids lived in memory until something happened to
    // save — and the registry is not even open on the roster path, so every
    // lookup returned null anyway. This is the door every change goes through,
    // and by the time anything is saved the registry is loaded.
    writeChart(STORAGE_KEY, seasonId(), { ...state, version: STATE_VERSION, depthChart: stampPlayerIds(state.depthChart) });
}

/**
 * Publishing and taking the official roster. See utils/officialVersion.js —
 * free agency gets the identical four, and one copy of the comparison they
 * turn on is the point.
 */
const official = createOfficialVersion({
    stage: STORAGE_KEY,
    seasonId,
    loadState,
    saveState,
    migrate,
    version: STATE_VERSION,
    stampIds: stampPlayerIds,
    isRoster: true,
});

export const loadOfficial = () => official.loadOfficial();
export const isOwn = () => official.isOwn();
export const officialStamp = () => official.officialStamp();
/** Guarded like every other write: an archived season is not a workspace. */
export const publishOfficial = (state) => (canEdit({ kind: 'stage', shared: true }) ? official.publishOfficial(state) : false);
export const adoptOfficial = () => official.adoptOfficial();
export const fillFromOfficial = () => official.fillFromOfficial();
export const countDisplaced = () => official.countDisplaced();
// Re-exported so a view asks the stage it is showing, not two modules.
export { canPublish } from './officialVersion';

// ---------------------------------------------------------------------------
// CSV Import
// ---------------------------------------------------------------------------

/**
 * A starting file for somebody building a depth chart in a spreadsheet.
 *
 * Worked rows rather than a bare header: the header alone does not show that
 * `R:` marks a reserve slot or that `:24/1` records how a player arrived, and
 * those are exactly the two things nobody guesses.
 */
export function resolvePosition(declaredPos, positionConfig, depthChart) {
    const allPositions = [...positionConfig.offense, ...positionConfig.defense];
    const exactMatches = allPositions.filter(p => p.label === declaredPos);
    if (exactMatches.length > 0) {
        exactMatches.sort((a, b) => {
            const lenA = (depthChart[a.id] ?? []).filter(Boolean).length;
            const lenB = (depthChart[b.id] ?? []).filter(Boolean).length;
            return lenA - lenB;
        });
        return exactMatches[0].id;
    }
    // Third: what he PLAYS against where the chart lets him STAND.
    //
    // Exact and major both compare LABELS, so an OT finds nothing when the
    // chart offers LT and RT — reported as "no matching position row" for 132
    // players. positionTaxonomy answers the actual question, and includes
    // positions declared compatible with his, which is what placement is for
    // and what identity must never use.
    const allowed = new Set(rowsFor(declaredPos));
    if (allowed.size) {
        const covered = allPositions.filter(p => allowed.has(p.label));
        if (covered.length > 0) {
            covered.sort((a, b) => {
                const lenA = (depthChart[a.id] ?? []).filter(Boolean).length;
                const lenB = (depthChart[b.id] ?? []).filter(Boolean).length;
                return lenA - lenB;
            });
            return covered[0].id;
        }
    }

    const major = declaredPos.split('.')[0];
    const majorMatches = allPositions.filter(p => p.label.split('.')[0] === major);
    if (majorMatches.length > 0) {
        majorMatches.sort((a, b) => {
            const lenA = (depthChart[a.id] ?? []).filter(Boolean).length;
            const lenB = (depthChart[b.id] ?? []).filter(Boolean).length;
            return lenA - lenB;
        });
        return majorMatches[0].id;
    }
    return null;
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

// Roster auto-fetch is a pluggable adapter, same pattern as Draft's live sync
// (see useDraftState.js's ESPNProvider discovery): the module is discovered
// via import.meta.glob so the app builds and runs fine with it absent, same
// as ESPNProvider.js — this one just doesn't exist yet. The previous
// hardcoded fetch here pulled directly
// from ourlads.com via a public CORS proxy — dropped because Ourlads' Terms
// explicitly prohibit automated access/reproduction of their depth charts
// (see project memory: project_ourlads_scraping_legal_risk). An adapter
// backed by a licensed/authorized source can be dropped in at the path below
// without touching this file again; must implement `fetchRosterHTML(): Promise<string>`
// returning HTML in the same shape parseHTMLToRoster() already parses.
// import.meta.glob() requires a literal string argument — Vite parses it
// statically at build time, not at runtime — so the path can't be shared
// via a variable and has to be repeated (matches the ESPNProvider pattern).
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
