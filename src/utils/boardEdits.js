/**
 * What can be done to a board, as functions over its entries. Scouting and the
 * player card both edit through these, so there is one board editor.
 *
 * `ranked` is the board's players as rankBoard gives them: where each one
 * stands, which the entries alone do not say.
 */
import { rankBoard, moveToRank, between } from './boardRanking';
import { makeEntry, loadState, saveState } from './scoutingState';
import { playerKey } from './playerKey';

const indexOf = (entries, id) => entries.findIndex(e => e.playerId === id);

/** Writes ONE player's placement. Nobody else moves and nobody else is written. */
export function placeEntry(entries, player, placement) {
    const out = [...entries];
    const updatedAt = new Date().toISOString();
    const at = indexOf(out, player.id);
    if (at !== -1) out[at] = { ...out[at], ...placement, updatedAt };
    else {
        out.push({
            ...makeEntry(player.name, player.position, player.school ?? '', player.id ?? null),
            ...placement,
            updatedAt,
        });
    }
    return out;
}

/** After the last player of a tier. */
const endOfTier = (ranked, round, tier) => {
    const last = ranked.filter(p => p.round === round && p.tier === tier).pop() ?? null;
    return { round, tier, withinGroup: between(last, null, round, tier) };
};

/**
 * A card's changes to one player. `updated` carries the fields that changed, or
 * all of them; `personalRank`, where given, moves him to that total rank.
 * `who` names a player the board does not rank, should he need an entry.
 */
export function applyEntry(entries, updated, ranked, who = null) {
    if (!updated.playerId) return entries;
    const current = ranked.find(p => p.id === updated.playerId) ?? null;
    // The rank is read off the ordering, never stored: a stored copy would
    // start competing with it.
    const { personalRank: wanted, ...fields } = updated;
    // Placing him again undoes a clear, or the flag would keep him unranked.
    if (fields.round != null) fields.cleared = false;

    let out = [...entries];
    const at = indexOf(out, updated.playerId);
    if (at !== -1) out[at] = { ...out[at], ...fields };
    else {
        const known = current ?? who ?? fields;
        out.push({ ...makeEntry(known.name, known.position, known.school ?? '', updated.playerId), ...fields });
    }
    if (!current) return out;

    // Typing a total rank is a MOVE: he takes that place and adopts its tier.
    if (wanted != null && wanted !== current.overallRank) {
        const moved = moveToRank(ranked, current, wanted);
        return moved ? placeEntry(out, current, moved) : out;
    }
    const round = 'round' in fields ? fields.round : current.round;
    const tier = 'tier' in fields ? fields.tier : current.tier;
    // A tier chosen directly: he goes to the end of it.
    return round !== current.round || tier !== current.tier
        ? placeEntry(out, current, endOfTier(ranked, round, tier))
        : out;
}

/**
 * The ranking list dragged into `newOrder` (player keys). Exactly one player
 * moved; returns the entries with him placed, or null when nothing did.
 */
export function reorder(entries, ranked, newOrder) {
    const oldOrder = ranked.map(playerKey);
    let first = 0;
    while (first < oldOrder.length && oldOrder[first] === newOrder[first]) first += 1;
    if (first === oldOrder.length) return null;
    let last = oldOrder.length - 1;
    while (last > first && oldOrder[last] === newOrder[last]) last -= 1;

    // He is at one end of the changed span: moved up he is the first difference,
    // moved down the first difference is the man he passed.
    const movedKey = newOrder[first] === oldOrder[last] ? newOrder[first] : newOrder[last];
    const at = newOrder.indexOf(movedKey);
    const byKey = new Map(ranked.map(p => [playerKey(p), p]));
    const moved = byKey.get(movedKey);
    if (at === -1 || !moved) return null;

    const before = byKey.get(newOrder[at - 1]) ?? null;
    const after = byKey.get(newOrder[at + 1]) ?? null;
    const host = before ?? after;
    if (!host) return null;
    const round = host.round ?? null;
    const tier = host.tier ?? null;
    return placeEntry(entries, moved, { round, tier, withinGroup: between(before, after, round, tier) });
}

const byPlayer = (entries) => {
    const map = new Map(entries.filter(e => e.playerId).map(e => [e.playerId, e]));
    return (name, player) => map.get(player?.id) ?? null;
};

/**
 * Rows of the Add Players form on a board, ranks applied last as moves against
 * the ordering the rows before produced.
 *
 * @param {Array<object>} rows  as reviewed, each with its player's `id`
 * @param {Array} pool  the board's players, the new ones among them
 */
export function addPlayers(entries, rows, pool) {
    let out = [...entries];
    rows.forEach((r) => {
        const round = r.round === '' ? null : parseInt(r.round, 10);
        const tier = r.tier === '' ? null : parseInt(r.tier, 10);
        const patch = {
            position: r.positionOverride || r.position, school: r.school, tag: r.tag, round, tier,
            strengths: r.strengths, weaknesses: r.weaknesses, notes: r.notes,
            updatedAt: new Date().toISOString(),
            // A board file says the order within a tier.
            ...(r.withinGroup != null ? { withinGroup: r.withinGroup } : {}),
        };
        const at = indexOf(out, r.id);
        if (at === -1) {
            out.push({ ...makeEntry(r.name, r.position, r.school, r.id), ...patch });
            return;
        }
        // A blank field says nothing about him and must not wipe what the board
        // says. His position there is the board's own reading, so it changes
        // only where the board position was filled in.
        const given = Object.fromEntries(Object.entries(patch).filter(([key, value]) =>
            key !== 'position' && value != null && value !== '' && value.length !== 0));
        // A place is a round and a tier together.
        if (round == null) delete given.tier;
        else given.tier = tier;
        if (r.positionOverride) given.position = r.positionOverride;
        out[at] = { ...out[at], ...given };
    });

    let ordering = rankBoard(pool, byPlayer(out));
    rows.forEach((r) => {
        if (r.rank === '') return;
        const who = ordering.find(p => p.id === r.id);
        const moved = who ? moveToRank(ordering, who, parseInt(r.rank, 10)) : null;
        if (!moved) return;
        out = placeEntry(out, who, moved);
        ordering = rankBoard(pool, byPlayer(out));
    });
    return out;
}

/**
 * A corrected name and school on every board that has him, and the position on
 * the board being edited only: that one is the analyst's opinion.
 *
 * @returns {Object<string, object>} each board's state, saved
 */
export function renameOnBoards(boardIds, active, id, { name, position, school }) {
    return Object.fromEntries(boardIds.map((boardId) => {
        const board = loadState(boardId);
        if (indexOf(board.entries, id) === -1) return [boardId, board];
        const patch = boardId === active ? { name, position, school } : { name, school };
        const updated = { ...board, entries: board.entries.map(e => (e.playerId === id ? { ...e, ...patch } : e)) };
        saveState(boardId, updated);
        return [boardId, updated];
    }));
}
