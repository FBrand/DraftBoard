/**
 * One incoming player under review: what was entered, what the fields show, and
 * who it is taken to be. The review element draws this; nothing here is stored.
 */
import { match } from './matchPlayer';
import { byId, createPlayers, fillBlanksMany } from './playerRegistry';
import { nameKey } from './nameMatcher';
import { canonicalPosition } from './positionTaxonomy';

export const NEW = 'new';

/** `edit`, `fixed` or absent (hidden), per preset. Free agency uses `roster`. */
export const PRESETS = {
    scouting: { name: 'edit', position: 'edit', positionOverride: 'edit', school: 'edit', draftYear: 'fixed' },
    draft: { name: 'edit', position: 'edit', positionOverride: 'edit', school: 'edit', team: 'fixed', draftYear: 'fixed', draftRound: 'fixed', pickNumber: 'fixed' },
    // A loaded picks file writes no board, so it asks for no board's reading.
    picks: { name: 'edit', position: 'edit', school: 'edit', team: 'fixed', draftYear: 'fixed', draftRound: 'fixed', pickNumber: 'fixed' },
    // A player named in an old full-session file (utils/sessionIds).
    session: { name: 'edit', position: 'edit', school: 'edit', draftYear: 'fixed' },
    udfa: { name: 'edit', position: 'edit', school: 'edit', team: 'edit', draftYear: 'fixed' },
    roster: {
        name: 'edit', position: 'edit', school: 'edit', spot: 'edit', team: 'fixed',
        previousTeam: 'edit', draftYear: 'edit', draftRound: 'edit',
    },
};

const IDENTITY = ['name', 'position', 'school'];
const FROM_RECORD = {
    name: 'name', position: 'position', school: 'school', team: 'team', previousTeam: 'previousTeam',
    draftYear: 'draftYear', draftRound: 'draftRound', pickNumber: 'draftPick',
};

export const isPlayer = row => !!row.choice && row.choice !== NEW;

// A row from a file with its own registry is matched against that one.
const recordOf = (row, id) => row.pool?.find(p => p.id === id) ?? byId(id);

function matching(row, players) {
    const f = row.fields;
    const signing = row.preset === 'roster';
    return match({
        id: row.id,
        name: f.name,
        position: f.position || f.spot,
        school: f.school,
        draftYear: f.draftYear,
        ...(signing && f.previousTeam ? { from: f.previousTeam } : {}),
        ...(signing ? { team: f.team } : {}),
    }, { players: row.pool ?? players });
}

/** Selecting a player fills the fields a person could have typed. */
function filled(row, player) {
    const fields = { ...row.entered };
    Object.entries(FROM_RECORD).forEach(([field, key]) => {
        const value = player?.[key];
        if (PRESETS[row.preset][field] === 'edit' && value != null && value !== '') fields[field] = value;
    });
    // Where this board sees him elsewhere than his record does, that stays. In
    // the draft forms a typed position only serves to find him.
    const seen = row.entered.position;
    if (row.preset === 'scouting' && seen && player?.position
        && canonicalPosition(seen) !== canonicalPosition(player.position)) {
        fields.positionOverride ||= seen;
    }
    // A signing comes from the club the record has him at.
    if (row.preset === 'roster' && player?.team && player.team !== fields.team) fields.previousTeam = player.team;
    return fields;
}

/**
 * Recomputes the candidates, and the choice where nobody has made one. Whoever
 * does this for many rows reads the registry once and passes it in.
 */
export function refresh(row, players = null) {
    const { exactMatch, matches } = matching(row, players);
    if (exactMatch) {
        const kept = { ...row, matches, locked: true, choice: exactMatch.id };
        return row.choice === exactMatch.id && row.locked ? { ...row, matches } : { ...kept, fields: filled(row, exactMatch) };
    }
    let { choice } = row;
    if (!row.decided) choice = matches.length ? null : NEW;
    return { ...row, matches, locked: false, choice };
}

/**
 * @param {keyof PRESETS} preset
 * @param {object} entered what was typed or imported; `id` if the source has one
 * @param {object} [fixed] what the screen determines, whatever was entered
 * @param {object[]} [players] the registry, read once for many rows
 * @param {object[]} [pool] a registry that is not the store's
 */
export function createRow(preset, { id = null, ...entered } = {}, fixed = {}, players = null, pool = null) {
    const fields = { ...entered, ...fixed };
    return refresh({ preset, id, pool, entered: fields, fields, choice: null, decided: false, locked: false, matches: [] }, players);
}

/** A candidate's id, or NEW. A perfect match cannot be unselected. */
export function choose(row, choice) {
    if (row.locked) return row;
    if (choice === NEW) return { ...row, choice, decided: true, fields: { ...row.entered } };
    return { ...row, choice, decided: true, fields: filled(row, recordOf(row, choice)) };
}

export function edit(row, key, value) {
    const entered = { ...row.entered, [key]: value };
    // Filling in what his record leaves blank is not changing who he is.
    if (IDENTITY.includes(key) && isPlayer(row) && recordOf(row, row.choice)?.[key]) {
        // Another name, position or school is another player.
        return refresh({ ...row, id: null, entered, fields: { ...entered }, choice: NEW, decided: true, locked: false });
    }
    const next = { ...row, entered, fields: { ...row.fields, [key]: value } };
    return isPlayer(row) ? next : refresh(next);
}

/** 'perfect', 'chosen', 'new', or 'open' while a choice is still owed. */
export function statusOf(row) {
    if (row.locked) return 'perfect';
    if (row.choice === NEW) return 'new';
    return row.choice ? 'chosen' : 'open';
}

/**
 * The id of every confirmed row: the chosen player's, his blanks filled, or a
 * new record's. One write for each, however many rows.
 */
export function settleIds(reviews) {
    fillBlanksMany(reviews.filter(isPlayer).map(r => ({
        id: r.choice, position: r.fields.position, school: r.fields.school,
    })));
    const fresh = reviews.filter(r => !isPlayer(r));
    const made = createPlayers(fresh.map(({ fields: f }) => ({
        name: f.name, position: f.position, school: f.school, draftYear: f.draftYear,
    })));
    const idOf = new Map(fresh.map((r, i) => [r, made[i]]));
    return reviews.map(r => (isPlayer(r) ? r.choice : idOf.get(r)));
}

/** For each row of one import, the earlier row that is the same player, or -1. */
export function repeats(reviews) {
    const first = new Map();
    return reviews.map((row, i) => {
        if (!row) return -1;
        const f = row.fields;
        const key = isPlayer(row) ? row.choice
            : `${nameKey(f.name ?? '')}|${canonicalPosition(f.position)}|${String(f.school ?? '').trim().toLowerCase()}|${f.draftYear ?? ''}`;
        if (first.has(key)) return first.get(key);
        first.set(key, i);
        return -1;
    });
}

/** Whether a row still holds its import back. */
export const unresolved = (row, repeatOf) => !String(row.fields.name ?? '').trim() || statusOf(row) === 'open' || repeatOf >= 0;

/** What heads a review: how much is left to decide. */
export const reviewHeading = (open, ready) => {
    if (open) return `${open} problem${open === 1 ? '' : 's'}`;
    return ready ? 'All clear' : 'Checking…';
};
