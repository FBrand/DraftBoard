/**
 * Which players a season uses, marked on the players.
 *
 * Two markers, because "can be ranked" and "has to be loaded" differ: a veteran
 * on the roster must be loaded and is not a prospect. `inPools` is the cast;
 * `usedIn` is everyone the season touches, and the cast is always inside it.
 * A shared client loads only `usedIn` for its season.
 */
import { repository } from '../data/repository';
import { byId, loadRegistry, PLAYERS } from './playerRegistry';
import { playerFields } from '../data/fieldNames';

export function markSeason(ids, seasonId, { cast = false } = {}) {
    if (!seasonId) return;
    const changes = [];
    new Set((ids ?? []).filter(Boolean)).forEach((id) => {
        const record = byId(id);
        if (!record) return;
        const patch = {};
        if (!record.usedIn?.includes(seasonId)) patch.usedIn = [...(record.usedIn ?? []), seasonId];
        if (cast && !record.inPools?.includes(seasonId)) patch.inPools = [...(record.inPools ?? []), seasonId];
        if (Object.keys(patch).length) changes.push({ id: record.id, doc: playerFields.lean(patch), merge: true });
    });
    if (changes.length) repository.commit(PLAYERS, changes);
}

/** Takes a player out of a season's pool; his record and its loading stay. */
export function leaveSeason(id, seasonId) {
    const record = id ? byId(id) : null;
    if (!seasonId || !record?.inPools?.includes(seasonId)) return;
    repository.commit(PLAYERS, [{
        id: record.id,
        doc: playerFields.lean({ inPools: record.inPools.filter(s => s !== seasonId) }),
        merge: true,
    }]);
}

/**
 * Whether this player was taken out of the season's pool. A record that never
 * carried a marker is not a removal.
 */
export function removedFrom(record, seasonId) {
    return !!seasonId && Array.isArray(record?.inPools) && !record.inPools.includes(seasonId);
}

/** Everybody a board of this season can rank, whether or not it has placed him. */
export function seasonCast(seasonId) {
    if (!seasonId) return [];
    return loadRegistry()
        .filter(p => !p.hidden && p.inPools?.includes(seasonId))
        .map(p => ({ name: p.name, position: p.position ?? '', school: p.school ?? '', id: p.id }));
}

/**
 * Loads the whole registry, for whoever is about to create a player: somebody
 * outside this season's pool must be found rather than minted twice.
 */
export function ensureAllPlayers() {
    return repository.unscope(PLAYERS);
}
