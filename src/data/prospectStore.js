/**
 * Who has been taken out of a season's pool, one document per player under his
 * id, so it can be listed and undone.
 */
import { repository } from './repository';

export const hiddenPath = (seasonId) => `seasons/${seasonId ?? '_'}/prospect_hidden`;

export function openProspects(seasonId) {
    if (!seasonId) return Promise.resolve();
    // Failing to read again what is already held leaves nothing missing.
    const path = hiddenPath(seasonId);
    return repository.reread(path, { quiet: repository.hasRead(path) });
}

export const readHidden = (seasonId) => Object.keys(repository.view(hiddenPath(seasonId)));

export const writeHidden = (seasonId, playerId, doc = { at: Date.now() }) =>
    repository.commitMany([{ collection: hiddenPath(seasonId), id: playerId, doc }]);

export const removeHidden = (seasonId, playerId) =>
    repository.commitMany([{ collection: hiddenPath(seasonId), id: playerId, doc: null }]);
