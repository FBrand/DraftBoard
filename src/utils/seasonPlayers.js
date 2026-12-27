/**
 * Which players a season uses.
 *
 * Two lists, because "can be ranked" and "has to be loaded" differ: a veteran on
 * the roster must be loaded and is not a prospect. Experts mark it on the players
 * (`usedIn`, `inPools`), and a shared client loads only `usedIn` for its season.
 * Anybody else keeps their own lists in the season, never on a player: that
 * would leave them a private copy of him that hides every later correction.
 */
import { repository } from '../data/repository';
import { readHidden } from '../data/prospectStore';
import { byId, canonicalId, loadRegistry, patchPlayers, PLAYERS } from './playerRegistry';
import { seasonFields } from '../data/fieldNames';
import { writeSetup } from '../data/setupStore';

const listPath = seasonId => `seasons/${seasonId}/setup`;
// view(): this browser's own list is there before the season's lists have been read.
const own = seasonId => (seasonId ? repository.view(listPath(seasonId)).cast : null) ?? {};
const listed = (ids, id) => !!id && (ids ?? []).some(held => canonicalId(held) === id);
/** Started by a visitor, so nobody has marked players for it. */
const theirsAlone = seasonId => !!repository.get('seasons', seasonId)?.[seasonFields.map.madeHere];
const takenOut = (seasonId, id) => !repository.isExpert() && readHidden(seasonId).includes(id);

export const isUsed = (record, seasonId) => !!record?.usedIn?.includes(seasonId) || listed(own(seasonId).used, record?.id);
export const inPool = (record, seasonId) => !!record?.inPools?.includes(seasonId) || listed(own(seasonId).pool, record?.id);

function markOwn(ids, seasonId, cast) {
    const held = own(seasonId);
    const add = list => [...new Set([...(list ?? []), ...ids])];
    const used = add(held.used), pool = cast ? add(held.pool) : held.pool ?? [];
    if (used.length === (held.used?.length ?? 0) && pool.length === (held.pool?.length ?? 0)) return;
    writeSetup(seasonId, 'cast', { used, pool }, { merge: true });
}

export function markSeason(ids, seasonId, { cast = false } = {}) {
    if (!seasonId) return;
    const wanted = [...new Set((ids ?? []).filter(Boolean))];
    if (!repository.isExpert()) { markOwn(wanted, seasonId, cast); return; }
    const changes = [];
    wanted.forEach((id) => {
        const record = byId(id);
        if (!record) return;
        const patch = {};
        if (!record.usedIn?.includes(seasonId)) patch.usedIn = [...(record.usedIn ?? []), seasonId];
        if (cast && !record.inPools?.includes(seasonId)) patch.inPools = [...(record.inPools ?? []), seasonId];
        if (Object.keys(patch).length) changes.push({ id: record.id, patch });
    });
    patchPlayers(changes);
}

/** Marks players as of a season's class: `added` is season -> ids. */
export async function addToSeasons(added) {
    if (!Object.keys(added ?? {}).length) return;
    await ensureAllPlayers();
    Object.entries(added).forEach(([seasonId, ids]) => markSeason(ids, seasonId, { cast: true }));
}

/** Takes a player out of a season's pool; his record and its loading stay. */
export function leaveSeason(id, seasonId) {
    // For anybody else the removal list (prospect_hidden) is the whole record of it.
    const record = id && repository.isExpert() ? byId(id) : null;
    if (!seasonId || !record?.inPools?.includes(seasonId)) return;
    patchPlayers([{ id: record.id, patch: { inPools: record.inPools.filter(s => s !== seasonId) } }]);
}

/**
 * Whether this player was taken out of the season's pool. A record that never
 * carried a marker is not a removal.
 */
export function removedFrom(record, seasonId) {
    if (!seasonId || !record) return false;
    if (takenOut(seasonId, record.id)) return true;
    if (!repository.isExpert() && (theirsAlone(seasonId) || inPool(record, seasonId))) return false;
    return Array.isArray(record.inPools) && !record.inPools.includes(seasonId);
}

/** Everybody a board of this season can rank, whether or not it has placed him. */
export function seasonCast(seasonId) {
    if (!seasonId) return [];
    // The lists resolved once, not once per player.
    const added = new Set((own(seasonId).pool ?? []).map(canonicalId));
    const removed = new Set(repository.isExpert() ? [] : readHidden(seasonId));
    return loadRegistry()
        .filter(p => !p.hidden && (p.inPools?.includes(seasonId) || added.has(p.id)) && !removed.has(p.id))
        .map(p => ({ name: p.name, position: p.position ?? '', school: p.school ?? '', id: p.id }));
}

/**
 * Loads the whole registry, for whoever is about to create a player: somebody
 * outside this season's pool must be found rather than minted twice.
 */
export function ensureAllPlayers() {
    return repository.unscope(PLAYERS);
}

/**
 * A season marked by experts loads only their players. Somebody else's own lists
 * may name more: then everybody is loaded. For after the players and the season's
 * lists have both arrived.
 */
export function ensureOwnPlayers(seasonId) {
    const missing = !repository.isExpert() && (own(seasonId).used ?? []).some(id => !byId(id));
    return missing ? ensureAllPlayers() : Promise.resolve();
}
