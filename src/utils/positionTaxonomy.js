import { readSetting, writeSetting, onSettingsChange } from './sharedSettings';
/**
 * What a man plays, versus where he lines up.
 *
 * Three vocabularies describe the same football, and nothing until now
 * translated between them:
 *
 *   rankings files   EDGE, IOL, OT, DL.1T, CB      — what he PLAYS
 *   the picks file   DE, OG, G, DT, OLB, Edge      — whatever the source said
 *   the depth chart  LDE, RDE, LG, C, RG, DT.1T    — where he STANDS
 *
 * The cost of that gap, all from one missing table:
 *
 *   - the registry minted a second record for one man whenever two sources
 *     labelled him differently — seven of the twelve duplicates found were
 *     an alignment against a position (LDE|RDE, EDGE|LDE, OG|LG, DT|NT);
 *   - the roster sync reports "no matching position row" for an OT when the
 *     chart offers LT and RT, because `resolvePosition` compares labels;
 *   - DL.1T does not reach the DT.1T row, for the same reason.
 *
 * TWO RELATIONS, and the difference is load-bearing.
 *
 * CONTAINMENT is a position and the rows it covers. It is a fact about
 * football: a left defensive end IS an edge rusher. It NORMALISES a label, so
 * it is safe for identity — LDE and EDGE are one man written two ways.
 *
 * COMPATIBILITY is two DIFFERENT positions that can fill each other's rows. A
 * tackle can play guard. It must NEVER be used for identity: collapsing OT and
 * IOL would merge two men who happen to share a name, one a tackle and one a
 * guard, which is the exact failure the registry exists to prevent.
 *
 *   identity  -> containment only
 *   placement -> containment + compatibility
 */

/** Player position -> the depth-chart rows it covers. */
export const COVERS = {
    QB: ['QB'],
    RB: ['RB'],
    FB: ['RB'],
    WR: ['WR.X', 'WR.Z', 'WR.S'],
    'WR.S': ['WR.S'],
    TE: ['TE'],
    OT: ['LT', 'RT'],
    IOL: ['LG', 'C', 'RG'],
    'IOL.G': ['LG', 'RG'],
    'IOL.C': ['C'],
    EDGE: ['LDE', 'RDE'],
    DL: ['DT.1T', 'DT.3T'],
    'DL.1T': ['DT.1T'],
    'DL.3T': ['DT.3T'],
    'DL.5T': ['LDE', 'RDE'],
    LB: ['LB.W', 'LB.M', 'LB.S'],
    'LB.I': ['LB.M'],
    'LB.O': ['LB.W', 'LB.S'],
    CB: ['CB.L', 'CB.R', 'CB.N'],
    'CB.N': ['CB.N'],
    S: ['S.S', 'S.F'],
    P: ['P'],
    K: ['K'],
    LS: ['LS'],
};

/**
 * Labels other sources use for a position this app names differently.
 *
 * Only unambiguous ones. `DB`, `OL` and `WR/TE` are deliberately absent: they
 * name a group rather than a position, and guessing which half is meant is how
 * a wrong record gets written confidently.
 */
export const ALIASES = {
    DE: 'EDGE',
    DT: 'DL',
    NT: 'DL.1T',
    OG: 'IOL.G',
    G: 'IOL.G',
    OC: 'IOL.C',
    // OLB means an edge rusher in a 3-4 and an off-ball linebacker in a 4-3.
    // Containment has to be a function — one label, one position — or
    // samePosition becomes incoherent, so it resolves to the linebacker family
    // and the EDGE <-> LB pair below carries the 3-4 case for placement.
    OLB: 'LB.O',
    LOLB: 'LB.O',
    ROLB: 'LB.O',
    ILB: 'LB.I',
    MLB: 'LB.I',
    FS: 'S',
    SS: 'S',
};

/**
 * Positions that can fill each other's rows. Symmetric, and deliberately
 * small: every pair here is a scheme opinion the expert owns, not a fact, so
 * it starts at what has actually been asked for and grows by editing rather
 * than by guessing.
 */
export const DEFAULT_COMPATIBLE = [
    ['OT', 'IOL'],     // a tackle kicking inside to guard
    ['EDGE', 'DL'],    // five-technique and interior rusher are one body
    ['CB', 'S'],       // the nickel, filed either way by different sources
    ['EDGE', 'LB'],    // the 3-4 outside linebacker, and the EDGE|LB duplicate
    ['TE', 'FB'],
];

// Pairs, deliberately NOT a graph: EDGE reaches DL and EDGE reaches LB, but a
// linebacker never reaches an interior line row. "LB can't play DT and vice
// versa" — closing this transitively would put one there.

// A row maps back to the NARROWEST position that covers it: DT.1T is a
// 1-tech before it is interior defensive line. Taking the first writer instead
// made DT.1T read as plain DL, and a player labelled DL.1T then failed to match
// his own row.
/**
 * Labels that name a GROUP rather than a position.
 *
 * `OL` does not say tackle or guard; `DB` does not say corner or safety. They
 * carry real information — just not enough to name one position — so they get
 * a third relation of their own.
 *
 * PLACEMENT ONLY, and in one direction. A group reaches every member's rows,
 * and `resolvePosition` already prefers the emptiest, so an OL lands wherever
 * there is most space. It is NOT used the other way: reading a man out of the
 * LG row still says IOL, never "some offensive lineman". And it never touches
 * identity — a group cannot be canonicalised to one of its members without
 * guessing which.
 */
export const DEFAULT_GROUPS = {
    OL: ['OT', 'IOL'],
    DB: ['CB', 'S'],
    'WR/TE': ['WR', 'TE'],
};

// ---------------------------------------------------------------------------
// The editable half
//
// Containment is not here. It is what identity compares through, so an edit
// that stops two labels matching starts minting duplicate records — the one
// table where being wrong is expensive. Compatibility and groups only ever
// widen where somebody MAY be placed, and the worst case is a near-fit in a
// slot you would rather have left empty, which is visible and reversible.
// ---------------------------------------------------------------------------

const LINEUP_KEY = 'position_lineup_v1';
const COMPATIBLE_KEY = 'position_compatible_v1';
const GROUPS_KEY = 'position_groups_v1';

let compatibleCache = null;
let groupsCache = null;
let lineupCache = null;
onSettingsChange(() => { compatibleCache = null; groupsCache = null; lineupCache = null; });

const up = (x) => String(x ?? '').trim().toUpperCase();

/** Pairs, as `OT/IOL, EDGE/DL`. Anything empty resets to the shipped set. */
export function getCompatible() {
    if (compatibleCache) return compatibleCache;
    try {
        const stored = JSON.parse(readSetting(COMPATIBLE_KEY) || 'null');
        if (Array.isArray(stored) && stored.length) {
            compatibleCache = stored
                .map(pair => (Array.isArray(pair) ? pair.map(up) : []))
                .filter(pair => pair.length === 2 && pair[0] && pair[1]);
            if (compatibleCache.length) return compatibleCache;
        }
    } catch { /* ignore */ }
    compatibleCache = DEFAULT_COMPATIBLE;
    return compatibleCache;
}

export function setCompatible(value) {
    const pairs = (Array.isArray(value) ? value : parsePairs(value))
        .map(pair => pair.map(up)).filter(pair => pair.length === 2 && pair[0] && pair[1]);
    compatibleCache = null;
    try {
        if (!pairs.length) writeSetting(COMPATIBLE_KEY, null);
        else writeSetting(COMPATIBLE_KEY, JSON.stringify(pairs));
    } catch { /* ignore */ }
    return getCompatible();
}

/** Groups as edited before the matrix replaced their field; the matrix starts from them. */
export function getGroups() {
    if (groupsCache) return groupsCache;
    try {
        const stored = JSON.parse(readSetting(GROUPS_KEY) || 'null');
        if (stored && typeof stored === 'object' && Object.keys(stored).length) {
            groupsCache = Object.fromEntries(Object.entries(stored)
                .map(([k, v]) => [up(k), (Array.isArray(v) ? v : []).map(up).filter(Boolean)])
                .filter(([k, v]) => k && v.length));
            if (Object.keys(groupsCache).length) return groupsCache;
        }
    } catch { /* ignore */ }
    groupsCache = DEFAULT_GROUPS;
    return groupsCache;
}

// ---------------------------------------------------------------------------
// Line-up: which spots each name may stand in (SPEC §8). Placement only. Who a
// player is stays with COVERS and ALIASES, or one tick could change what a name
// means and mint a duplicate. Special teams have no matrix.
// ---------------------------------------------------------------------------

export const OFFENSE_SPOTS = ['QB', 'RB', 'WR.X', 'WR.Z', 'WR.S', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'];
export const DEFENSE_SPOTS = ['LDE', 'DT.1T', 'DT.3T', 'RDE', 'LB.W', 'LB.M', 'LB.S', 'CB.L', 'CB.R', 'CB.N', 'S.S', 'S.F'];
export const SPECIAL = new Set(['P', 'K', 'LS']);

/** What is ticked before anybody ticks anything: a group is a name for all its members' spots. */
export function defaultLineup(groups = getGroups()) {
    const table = Object.fromEntries(Object.entries(COVERS)
        .filter(([name]) => !SPECIAL.has(name))
        .map(([name, spots]) => [name, [...spots]]));
    Object.entries(groups).forEach(([name, members]) => {
        table[name] = [...new Set(members.flatMap(member => COVERS[member] ?? []))];
    });
    return table;
}

export function getLineup() {
    if (lineupCache) return lineupCache;
    try {
        const stored = JSON.parse(readSetting(LINEUP_KEY) || 'null');
        if (stored && typeof stored === 'object' && Object.keys(stored).length) {
            lineupCache = stored;
            return lineupCache;
        }
    } catch { /* ignore */ }
    lineupCache = defaultLineup();
    return lineupCache;
}

export function setLineup(table) {
    const same = (a, b) => JSON.stringify(Object.keys(a).sort().map(k => [k, [...a[k]].sort()]))
        === JSON.stringify(Object.keys(b).sort().map(k => [k, [...b[k]].sort()]));
    lineupCache = null;
    try {
        writeSetting(LINEUP_KEY, same(table, defaultLineup()) ? null : JSON.stringify(table));
    } catch { /* ignore */ }
    return getLineup();
}

/** `OT/IOL, EDGE/DL` -> [['OT','IOL'], ['EDGE','DL']] */
export function parsePairs(text) {
    return String(text ?? '').split(',')
        .map(chunk => chunk.split('/').map(x => x.trim()).filter(Boolean))
        .filter(pair => pair.length === 2);
}

/** For the settings field, and for showing what is in force. */
export const formatPairs = (pairs) => pairs.map(p => p.join('/')).join(', ');

const ROW_TO_POSITION = (() => {
    const m = new Map();
    Object.entries(COVERS).forEach(([position, rows]) => {
        rows.forEach((row) => {
            const held = m.get(row);
            if (!held || rows.length < (COVERS[held] ?? []).length) m.set(row, position);
        });
    });
    return m;
})();

const clean = (label) => String(label ?? '').trim().toUpperCase();

/**
 * The player position a label denotes, whatever vocabulary it came from.
 * Returns '' for anything unrecognised — including URA, which is not a
 * position at all — so an unknown label never discriminates.
 */
export function canonicalPosition(label) {
    const raw = clean(label);
    if (!raw || raw === 'URA') return '';
    if (COVERS[raw]) return raw;
    if (ALIASES[raw]) return ALIASES[raw];
    // A row id: give back the position that covers it.
    if (ROW_TO_POSITION.has(raw)) return ROW_TO_POSITION.get(raw);
    // A sub-type nobody declared (DL.7T): fall back to its major, which is how
    // this app has always read a dotted label.
    const major = raw.split('.', 1)[0];
    if (COVERS[major]) return major;
    if (ALIASES[major]) return ALIASES[major];
    return raw;
}

/**
 * Do two labels denote the same position? Containment only — never
 * compatibility. An unknown on either side is not evidence of a difference,
 * which is the rule the name matcher already follows.
 */
export function samePosition(a, b) {
    const x = canonicalPosition(a);
    const y = canonicalPosition(b);
    if (!x || !y) return true;
    if (x === y) return true;

    // A sub-type is the same man described more precisely: a nose tackle IS a
    // defensive tackle, which is the Seumalo duplicate. So DL matches DL.1T,
    // while DL.1T and DL.3T stay apart — both sides declared a sub-type and
    // they differ, which is the only case where the sub-type is evidence.
    const [xMajor, xSub] = x.split('.');
    const [yMajor, ySub] = y.split('.');
    if (xMajor !== yMajor) return false;
    return !xSub || !ySub;
}

/**
 * Whether two labels are COMPATIBLE — close enough that one man could
 * plausibly be described either way by two different people.
 *
 * Deliberately not the same question as samePosition(), and deliberately not
 * wired into it. samePosition decides IDENTITY and stays strict: EDGE and DL
 * are different positions, and treating them as one would merge two men who
 * really are different. This is the softer question, and it exists for one
 * purpose — PROPOSING a match to somebody who can say yes or no.
 *
 * The live registry is what argued for it. Seven players were in it twice,
 * every pair the same man under two labels neither source could reconcile:
 * Mauigoa as OT and IOL, Faulk as EDGE and DL, Casey as IOL.G and OT, Bain as
 * DL.3T and EDGE. All four pairs are in the compatibility table already,
 * because the table was built for exactly this relationship — it was just
 * only being consulted for where a man can LINE UP, never for whether two
 * records describe him.
 *
 * Sub-types inherit their family's pairs, same rule rowsFor uses: an OLB is a
 * linebacker, so LB.O is compatible with everything LB is.
 */
export function compatiblePositions(a, b, pairs = getCompatible()) {
    const x = canonicalPosition(a);
    const y = canonicalPosition(b);
    if (!x || !y || x === y) return false;

    const majorOf = (p) => p.split('.', 1)[0];
    const reaches = (label, p) => label === p || label === majorOf(p);

    return pairs.some(([l, r]) =>
        (reaches(l, x) && reaches(r, y)) || (reaches(l, y) && reaches(r, x)));
}

/** Every row `label` may fill: those ticked for it, its family's, and compatible positions'. */
export function rowsFor(label, { own = false } = {}) {
    const position = canonicalPosition(label);
    if (!position) return [];

    const lineup = getLineup();
    const ticked = name => (SPECIAL.has(name) ? COVERS[name] : lineup[name] ?? COVERS[name] ?? []);
    const out = new Set(ticked(position));
    if (own) return [...out];

    // A sub-type inherits its family's pairs: LB.O is a linebacker, so an OLB
    // reaches the edge rows the EDGE <-> LB pair opens up. Matching only the
    // exact string left "OLB" with nothing but LB.W and LB.S.
    const major = position.split('.', 1)[0];
    ticked(major).forEach(r => out.add(r));
    const isMine = (name) => name === position || name === major;
    getCompatible().forEach(([a, b]) => {
        if (isMine(a)) ticked(b).forEach(r => out.add(r));
        if (isMine(b)) ticked(a).forEach(r => out.add(r));
    });
    return [...out];
}
