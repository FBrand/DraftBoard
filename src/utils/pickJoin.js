/**
 * Finding the player a pick is about.
 *
 * A pick used to say only his NAME, and every reconciliation between the saved
 * draft and a freshly parsed rankings file matched on it — four separate joins
 * in useDraftState. That is the same "a name is not an identity" fault that
 * put Diego Pounds in the registry twice, sitting in the middle of the draft.
 *
 * What it costs in practice: correct a drafted player's name and his pick stops
 * finding him. He reconciles as somebody the file has never heard of, losing
 * his board metadata — the school, the rank, the tier — and appearing as a
 * stranger who happens to have been drafted.
 *
 * So a pick records `playerId` now, and the join asks for that first.
 *
 * The name join is only for a row without an id, on either side (Live Sync
 * picks have none). Two different ids are two players, whatever their names.
 */
import { buildNameIndex, findMatchingIndex } from './nameMatcher';
import { canonicalId } from './playerRegistry';

/**
 * Builds a lookup over `list` that can be asked by id or by name.
 *
 * @param {Array<{id?: string, playerId?: string, name: string}>} list
 */
export function joinIndex(list) {
    const rows = list ?? [];
    const byId = new Map();
    rows.forEach((row, i) => {
        const own = row?.playerId ?? row?.id;
        const id = own && canonicalId(own);
        // First one wins: two rows claiming the same player is a corruption,
        // and quietly taking the later one would hide it.
        if (id && !byId.has(id)) byId.set(id, i);
    });
    const byName = buildNameIndex(rows);
    // A subject with an id can only be joined by name to a row without one.
    const nameless = byName.filter(({ index }) => !(rows[index]?.playerId ?? rows[index]?.id));
    return { rows, byId, byName, nameless };
}

/**
 * The index of whoever `subject` refers to, or -1.
 *
 * @param {{id?: string, playerId?: string, name: string, position?: string}} subject
 * @param {ReturnType<typeof joinIndex>} index
 */
export function findJoin(subject, index) {
    const own = subject?.playerId ?? subject?.id;
    const id = own && canonicalId(own);
    if (id && index.byId.has(id)) return index.byId.get(id);
    if (!subject?.name) return -1;
    return findMatchingIndex(subject.name, id ? index.nameless : index.byName);
}
