/**
 * The one matcher: who an incoming row might be. Used at ingestion only.
 */
import { basePos, getLevenshteinDistance, nameKey as toKey, normalizeString as normalize } from './nameMatcher';
import { compatiblePositions } from './positionTaxonomy';
import { byId, loadRegistry } from './playerRegistry';
import { inPool, isUsed } from './seasonPlayers';

/** Name 100, school 40, position 20, team 10, previous team 5. */
export const MAX_SCORE = 175;
/** What school and position alone score. */
export const DEFAULT_CUTOFF = 60;

// A whole draft compares 600 rows with every player, so each name is read once.
const once = fn => {
    const seen = new Map();
    return v => {
        if (!seen.has(v)) seen.set(v, fn(v));
        return seen.get(v);
    };
};
const normalizeString = once(normalize);
const nameKey = once(toKey);

const clean = v => String(v ?? '').trim();
const letters = name => normalizeString(name).replace(/ /g, '').length;
const year = v => Number.parseInt(v, 10) || null;

// Not nameMatcher's: that one drops "state", which makes Ohio State and Ohio one school.
const schoolKey = s => normalizeString(clean(s))
    .replace(/^the /, '').replace(/^university of /, '').replace(/ university$/, '');

function nameScore(a, b) {
    if (clean(a) === clean(b)) return 100;
    if (normalizeString(a) === normalizeString(b)) return 95;
    const [x, y] = [nameKey(a), nameKey(b)];
    if (x === y) return 85;
    if (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)) return 70;
    const allowed = Math.min(4, Math.floor(Math.min(letters(a), letters(b)) / 3));
    const typos = getLevenshteinDistance(x, y, allowed);
    return typos <= allowed ? 70 - typos * 10 : 0;
}

/** A renamed or merged player's earlier names count as his. */
const namesOf = player => [player, ...(player.aliases ?? [])].map(n => n.name);

function schoolScore(a, b) {
    if (!clean(a) || !clean(b)) return 20;
    return schoolKey(a) === schoolKey(b) ? 40 : 0;
}

function positionScore(a, b) {
    const [x, y] = [basePos(a), basePos(b)];
    if (!x || !y) return 10;
    if (x === y) return 20;
    return compatiblePositions(x, y) ? 10 : 0;
}

const sameTeam = (a, b) => !!clean(a) && clean(a).toUpperCase() === clean(b).toUpperCase();

// A signing says where he comes from, which the record holds as his current team.
function teamScore(incoming, player) {
    if (clean(incoming.from)) {
        if (sameTeam(incoming.from, player.team)) return 10;
        return sameTeam(incoming.from, player.previousTeam) ? 5 : 0;
    }
    return (sameTeam(incoming.team, player.team) ? 10 : 0)
        + (sameTeam(incoming.previousTeam, player.previousTeam) ? 5 : 0);
}

function yearFactor(a, b) {
    const [x, y] = [year(a), year(b)];
    if (!x || !y) return 0.95;
    const off = Math.abs(x - y);
    if (off === 0) return 1;
    return off === 1 ? 0.75 : 0;
}

function scoreOf(incoming, player) {
    const factor = yearFactor(incoming.draftYear, player.draftYear);
    if (!factor) return 0;
    const name = Math.max(...namesOf(player).map(other => nameScore(incoming.name, other)));
    // A completely different name is never a candidate, whatever else agrees.
    if (!name) return 0;
    const fields = name
        + schoolScore(incoming.school, player.school)
        + positionScore(incoming.position, player.position)
        + teamScore(incoming, player);
    return fields * factor;
}

function isPerfect(incoming, player) {
    return namesOf(player).some(name => clean(name) === clean(incoming.name))
        && !!basePos(incoming.position) && basePos(incoming.position) === basePos(player.position)
        && !!clean(incoming.school) && schoolKey(incoming.school) === schoolKey(player.school)
        && !!year(incoming.draftYear) && year(incoming.draftYear) === year(player.draftYear);
}

/**
 * Another player who could not be told from this one under this identity: the
 * same name, position, school and draft year (SPEC §3). Null when there is none.
 */
export function twinOf(id, { name, position, school }) {
    const self = byId(id);
    const born = year(self?.draftYear);
    if (!born) return null;
    const plays = basePos(position ?? self.position);
    return loadRegistry().find(p => p.id !== self.id && !p.hidden && year(p.draftYear) === born
        && clean(p.name) === clean(name) && basePos(p.position) === plays
        && schoolKey(p.school) === schoolKey(school)) ?? null;
}

/**
 * @param {object} incoming {id?, name, position?, school?, draftYear?, team?, previousTeam?, from?}
 *                          `from` is the team a signing brings him from.
 * @param {object} [options]
 * @param {string} [options.season] only that season's players
 * @param {number} [options.cutoff] score out of MAX_SCORE a candidate has to beat
 * @param {object[]} [options.players] the registry, read once by whoever matches many rows
 * @returns {{exactMatch: object|null, matches: Array<{player: object, percent: number}>}}
 */
export function match(incoming, { season = null, cutoff = DEFAULT_CUTOFF, players = null } = {}) {
    const known = incoming?.id ? byId(incoming.id) : null;
    const scored = [];
    const perfect = [];

    if (clean(incoming?.name)) {
        (players ?? loadRegistry()).forEach(player => {
            if (player.hidden || player.id === known?.id) return;
            if (season && !isUsed(player, season) && !inPool(player, season)) return;
            if (isPerfect(incoming, player)) perfect.push(player);
            const score = scoreOf(incoming, player);
            if (score > cutoff) scored.push({ player, score });
        });
    }

    const matches = scored
        .sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name))
        .map(({ player, score }) => ({ player, percent: Math.round((score / MAX_SCORE) * 100) }));

    if (known) return { exactMatch: known, matches: [{ player: known, percent: 100 }, ...matches] };
    return { exactMatch: perfect.length === 1 ? perfect[0] : null, matches };
}
