/**
 * Settings that belong to the tool rather than to any one board.
 *
 * Positional value is the clearest case. It decides the order of players
 * nobody has explicitly placed, so it was quietly shaping every board from a
 * hardcoded list in boardRanking.js — RGR's view of what a position is worth,
 * baked into code where nobody could see or change it. It is an opinion, and
 * opinions belong somewhere they can be edited.
 *
 * It is deliberately GLOBAL rather than per board. Positional value is how
 * this tool breaks ties when an analyst hasn't spoken; if Dan and Ryan
 * genuinely disagree about what a running back is worth, that disagreement
 * belongs in where they place players, not in a hidden default that makes
 * their untouched boards differ for reasons neither of them chose.
 */
import { safeHttpUrl, ATHLETIC_MATRIX_URL_KEY } from './appLinks';
import { TEAM_CONFIG, DEFAULT_ROUND_SIZES } from '../constants';
import { readSetting, readShared, writeSetting, onSettingsChange } from './sharedSettings';

const POSITION_VALUE_KEY = 'position_value_v1';
const TEAM_KEY = 'session_team_v1';
const ROUND_SIZES_KEY = 'round_sizes_v1';

/** The order shipped with the app, most valuable first. */
export const DEFAULT_POSITION_VALUE = [
    'QB', 'EDGE', 'OT', 'WR', 'CB', 'DL', 'S', 'TE', 'LB', 'IOL', 'RB', 'FB', 'K', 'P', 'LS',
];

// Read on every ranking pass, so it is cached rather than re-parsed per call.
// Invalidated on write, which is the only thing that can change it.
let cached = null;
onSettingsChange(() => { cached = null; });

// The season being worked in, supplied by boardRegistry: importing it from
// here would close a cycle.
let season = { get: () => null, setRoundSizes: () => {} };
export function setSeasonSource(source) { season = source; }

/** The season being worked in, or null before one is known. */
export function activeSeason() {
    return season.get();
}

/** The year of the season being worked in — the class its picks belong to. */
export function draftYear() {
    return season.get()?.year ?? new Date().getFullYear();
}

function parseList(raw) {
    return String(raw ?? '')
        .split(/[\s,]+/)
        .map(p => p.trim().toUpperCase())
        .filter(Boolean);
}

export function getPositionValue() {
    if (cached) return cached;
    try {
        const stored = JSON.parse(readSetting(POSITION_VALUE_KEY) || 'null');
        if (Array.isArray(stored) && stored.length) {
            cached = stored.map(p => String(p).toUpperCase());
            return cached;
        }
    } catch { /* ignore */ }
    cached = DEFAULT_POSITION_VALUE;
    return cached;
}

/**
 * Replaces the order. Accepts a list or a comma/space separated string, so the
 * settings field can be a single text box rather than fifteen inputs.
 * Anything empty resets to the shipped order.
 */
export function setPositionValue(value) {
    const list = Array.isArray(value) ? value.map(p => String(p).toUpperCase()) : parseList(value);
    cached = null;
    try {
        if (!list.length) writeSetting(POSITION_VALUE_KEY, null);
        else writeSetting(POSITION_VALUE_KEY, JSON.stringify(list));
    } catch { /* ignore */ }
    return getPositionValue();
}

const COLUMN_ORDER_KEY = 'column_order_v1';

/** Left to right across the draft board, as shipped. */
export const DEFAULT_COLUMN_ORDER = ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'DL', 'EDGE', 'LB', 'CB', 'S'];

let columns = null;
onSettingsChange(() => { columns = null; });

export function getColumnOrder() {
    if (columns) return columns;
    try {
        const stored = JSON.parse(readSetting(COLUMN_ORDER_KEY) || 'null');
        if (Array.isArray(stored) && stored.length) { columns = stored; return columns; }
    } catch { /* ignore */ }
    columns = DEFAULT_COLUMN_ORDER;
    return columns;
}

/** Anything empty resets to the shipped order. */
export function setColumnOrder(value) {
    const list = Array.isArray(value) ? value.map(p => String(p).toUpperCase()) : parseList(value);
    columns = null;
    try {
        writeSetting(COLUMN_ORDER_KEY, list.length ? JSON.stringify(list) : null);
    } catch { /* ignore */ }
    return getColumnOrder();
}

export function isPositionValueCustom() {
    return getPositionValue() !== DEFAULT_POSITION_VALUE;
}

/**
 * How many picks each round of this draft has.
 *
 * Compensatory picks make the rounds uneven and move them year to year, so
 * this is something an expert states rather than something the app derives.
 * Everything about rounds — which round a pick belongs to, where the draft
 * ends, whether a signing is undrafted — is read off it.
 */
export function getRoundSizes() {
    const own = season.get()?.roundSizes;
    if (own?.length) return own;
    // Set before rounds belonged to a season.
    try {
        const stored = JSON.parse(localStorage.getItem(ROUND_SIZES_KEY) || 'null');
        if (Array.isArray(stored) && stored.length && stored.every(n => Number.isFinite(n) && n > 0)) {
            return stored;
        }
    } catch { /* ignore */ }
    return DEFAULT_ROUND_SIZES;
}

/** Accepts a list or a comma/space separated string. Empty resets. */
export function setRoundSizes(value) {
    const list = (Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/))
        .map(n => parseInt(n, 10))
        .filter(n => Number.isFinite(n) && n > 0);
    if (season.get()) season.setRoundSizes(list.length ? list : null);
    try {
        if (!list.length) localStorage.removeItem(ROUND_SIZES_KEY);
        else if (!season.get()) localStorage.setItem(ROUND_SIZES_KEY, JSON.stringify(list));
    } catch { /* ignore */ }
    return getRoundSizes();
}

/** The last overall pick of each round — the running total of the sizes. */
export function getRoundEnds() {
    let total = 0;
    return getRoundSizes().map(n => (total += n));
}

/** The final pick of the draft. Anything after it is a signing. */
export function getLastDraftPick() {
    const ends = getRoundEnds();
    return ends[ends.length - 1] ?? 0;
}

// An expert's own team is in their record; utils/team supplies it, which this cannot import.
let expert = { record: () => null, save: () => {} };
export function setTeamSource(source) { expert = source; }

const asTeam = value => String(value ?? '').trim().toUpperCase();
const inBrowser = () => {
    try { return asTeam(localStorage.getItem(TEAM_KEY)); } catch { return ''; }
};

/** The show's team: what goes onto a shared player. An admin sets it. */
export const getGlobalTeam = () => asTeam(readShared(TEAM_KEY)) || TEAM_CONFIG.abbreviation;

export function setGlobalTeam(value) {
    // Never removed: that would take the browser's copy of this person's own with it.
    writeSetting(TEAM_KEY, asTeam(value) || TEAM_CONFIG.abbreviation);
}

/** A team somebody really chose: this browser's, else the show's where one is set. Else ''. */
export const chosenTeam = () => inBrowser() || asTeam(readShared(TEAM_KEY));

/**
 * Whose offseason this is for the person here. Everyone on their roster plays for
 * them, everyone they draft on their own is drafted by them, and a free-agent
 * candidate is somebody they might sign. Theirs where chosen, else the show's.
 */
export function getSessionTeam() {
    return asTeam(expert.record()?.team) || inBrowser() || getGlobalTeam();
}

export function setSessionTeam(value) {
    const team = asTeam(value);
    try {
        if (!team) localStorage.removeItem(TEAM_KEY);
        else localStorage.setItem(TEAM_KEY, team);
    } catch { /* ignore */ }
    // Emptied, it follows the show's again.
    if (expert.record()) expert.save(team || null);
    return getSessionTeam();
}

/**
 * The club a signing on one's own chart writes onto the player. An expert's write
 * is everybody's, so only where their team is the show's.
 */
export function signingClub() {
    const team = getSessionTeam();
    return !expert.record() || team === getGlobalTeam() ? team : null;
}

/**
 * The Athletic Matrix store page credited on scouting cards. Already
 * overridable by `?matrixUrl=` and by build-time env; this is the same value,
 * settable from the app rather than only from a link somebody has to know to
 * construct.
 */
export function setAthleticMatrixUrl(value) {
    const url = safeHttpUrl(value);
    try {
        if (!value || !String(value).trim()) writeSetting(ATHLETIC_MATRIX_URL_KEY, null);
        else if (url) writeSetting(ATHLETIC_MATRIX_URL_KEY, url);
    } catch { /* ignore */ }
    // Reports back what was rejected, so the caller can say so rather than
    // silently keeping the old value.
    return { ok: !String(value ?? '').trim() || !!url, url };
}
