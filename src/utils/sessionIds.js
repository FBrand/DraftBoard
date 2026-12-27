/**
 * Full-session files from before ids: what in one names a player without an id,
 * and the file again with the ids written in. Converted here only, on import.
 */
import { playerFields, rowFields, slotFields, seasonFields, boardFields } from '../data/fieldNames';
import { recordFor } from './playerRegistry';
import { NEW, isPlayer } from './reviewRow';
import { match } from './matchPlayer';
import { nameKey } from './nameMatcher';
import { canonicalPosition } from './positionTaxonomy';

const ENTRIES = /^db_boards\/([^/]+)\/entries$/;
const CHART = /^db_seasons\/([^/]+)\/charts\/[^/]+\/(?:scopes\/[^/]+\/)?(rows|bands)$/;
const DRAFT = /^own_draft_(.+)$/;
const READ = ['db_players', 'db_boards', 'db_seasons'];

/** Every reference without an id, each able to take one or be taken out. */
function references(held) {
    const refs = [];
    const boards = held.get('db_boards') ?? {};
    const seasons = held.get('db_seasons') ?? {};
    const yearOf = sid => (seasons[sid] ? seasonFields.fat(seasons[sid]).year : null);

    held.forEach((value, key) => {
        const entries = key.match(ENTRIES);
        const chart = key.match(CHART);
        const draft = key.match(DRAFT);
        if (entries) {
            const season = boards[entries[1]] ? boardFields.fat(boards[entries[1]]).seasonId : null;
            // An entry from before ids is filed under "name|position".
            Object.entries(value).filter(([id, doc]) => doc && id.includes('|')).forEach(([id, doc]) => {
                const [name, position] = id.split('|');
                refs.push({
                    name: doc.n ?? doc.name ?? name, position: doc.p ?? position, school: doc.s ?? '',
                    draftYear: yearOf(season), season, cast: true, key,
                    set: (player) => {
                        value[player] ??= doc;
                        delete value[id];
                    },
                    drop: () => { delete value[id]; },
                });
            });
        } else if (chart) {
            const [, season, kind] = chart;
            Object.values(value).forEach((doc) => {
                const slots = doc?.s ?? doc?.slots;
                if (!Array.isArray(slots)) return;
                const label = kind === 'rows' ? rowFields.fat(doc).label : '';
                slots.forEach((slot, i) => {
                    if (!slot) return;
                    const { name, playerId } = typeof slot === 'string' ? { name: slot } : slotFields.fat(slot);
                    if (playerId || !name) return;
                    refs.push({
                        name, position: label ?? '', school: '', season, key,
                        set: (player) => {
                            slots[i] = { ...(typeof slot === 'string' ? { n: slot } : slot), i: player };
                        },
                        drop: () => { slots[i] = null; },
                    });
                });
            });
        } else if (draft) {
            const season = draft[1];
            (value.draftedPlayers ?? []).filter(p => p && !p.playerId && p.name).forEach((pick) => {
                refs.push({
                    name: pick.name, position: pick.position ?? '', school: pick.school ?? '',
                    draftYear: yearOf(season), season, key,
                    set: (player) => { pick.playerId = player; },
                    drop: () => { value.draftedPlayers = value.draftedPlayers.filter(p => p !== pick); },
                });
            });
        }
    });
    return refs;
}

/** One row per player named, however many places name him. */
function grouped(refs) {
    const groups = new Map();
    refs.forEach((ref) => {
        const key = `${nameKey(ref.name)}|${canonicalPosition(ref.position)}|${String(ref.school).trim().toLowerCase()}`;
        const same = groups.get(key) ?? groups.set(key, []).get(key);
        let group = same.find(g => !g.draftYear || !ref.draftYear || g.draftYear === ref.draftYear);
        if (!group) {
            group = { name: ref.name, position: ref.position, school: ref.school, draftYear: null, refs: [] };
            same.push(group);
        }
        group.draftYear ||= ref.draftYear ?? null;
        group.school ||= ref.school;
        group.refs.push(ref);
    });
    return [...groups.values()].flat().map((group, at) => ({ ...group, at }));
}

function open(text) {
    const parsed = JSON.parse(text);
    if (parsed?.format !== 'draftboard-session') return null;
    const held = new Map();
    Object.entries(parsed.data ?? {}).forEach(([key, value]) => {
        if (READ.includes(key) || ENTRIES.test(key) || CHART.test(key) || DRAFT.test(key)) held.set(key, JSON.parse(value));
    });
    return { parsed, held, groups: grouped(references(held)) };
}

/**
 * The players a session file names without an id, and the file's own registry to
 * match them against. Null when there are none, or the file cannot be read: the
 * import says what is wrong with it.
 */
export function unidentified(text) {
    let file;
    try {
        file = open(text);
    } catch {
        return null;
    }
    if (!file?.groups.length) return null;
    const players = Object.entries(file.held.get('db_players') ?? {})
        .map(([id, doc]) => ({ ...playerFields.fat(doc), id }))
        .filter(p => !p.mergedInto);
    return {
        players,
        rows: file.groups.map(({ name, position, school, draftYear, at }) => ({ name, position, school, draftYear, at })),
    };
}

/**
 * For a file of the old local app: every name without an id gets one of the
 * file's own, so that each person is asked about once, with everybody else. The
 * file's player of that name where there is one only, else a new one.
 */
export function withOwnIds(text) {
    const old = unidentified(text);
    if (!old) return text;
    return withIds(text, old.rows.map(({ at, ...entered }) => {
        const { exactMatch, matches } = match(entered, { players: old.players });
        const named = matches.filter(m => nameKey(m.player.name) === nameKey(entered.name));
        const id = exactMatch?.id ?? (named.length === 1 ? named[0].player.id : null);
        return { at, review: id ? { choice: id } : { choice: NEW, fields: { ...entered, draftYear: entered.draftYear ?? '' } } };
    }));
}

/** The file with each confirmed row's id written in. A row left out is removed. */
export function withIds(text, reviewed) {
    const { parsed, held, groups } = open(text);
    const players = held.get('db_players') ?? {};
    const taken = new Set(Object.keys(players));
    const touched = new Set(['db_players']);

    groups.forEach((group) => {
        const review = reviewed.find(r => r.at === group.at)?.review;
        group.refs.forEach(ref => touched.add(ref.key));
        if (!review) {
            group.refs.forEach(ref => ref.drop());
            return;
        }
        let id = isPlayer(review) ? review.choice : null;
        if (!id) {
            const made = recordFor(review.fields, taken);
            players[made.id] = made.doc;
            id = made.id;
        }
        // A season loads only the players marked as used in it.
        const record = playerFields.fat(players[id]);
        group.refs.forEach((ref) => {
            ref.set(id);
            if (!ref.season) return;
            record.usedIn = [...new Set([...(record.usedIn ?? []), ref.season])];
            if (ref.cast) record.inPools = [...new Set([...(record.inPools ?? []), ref.season])];
        });
        players[id] = playerFields.lean(record);
    });

    touched.forEach((key) => {
        const value = key === 'db_players' ? players : held.get(key);
        // A band is a list; a row keeps its empty slots, which are positions.
        if (CHART.test(key) && key.endsWith('/bands')) {
            Object.values(value).forEach((doc) => { if (Array.isArray(doc?.s)) doc.s = doc.s.filter(Boolean); });
        }
        parsed.data[key] = JSON.stringify(value);
    });
    return JSON.stringify(parsed);
}
