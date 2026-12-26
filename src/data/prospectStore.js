/**
 * Who has been taken out of a season's pool, one document per player under his
 * id, so it can be listed and undone.
 */
import { repository } from './repository';

export const hiddenPath = (seasonId) => `seasons/${seasonId ?? '_'}/prospect_hidden`;

export function openProspects(seasonId) {
    return seasonId ? repository.reread(hiddenPath(seasonId)) : Promise.resolve();
}

export const readHidden = (seasonId) => Object.keys(repository.view(hiddenPath(seasonId)));

export const writeHidden = (seasonId, playerId) =>
    repository.commitMany([{ collection: hiddenPath(seasonId), id: playerId, doc: { at: Date.now() } }]);

export const removeHidden = (seasonId, playerId) =>
    repository.commitMany([{ collection: hiddenPath(seasonId), id: playerId, doc: null }]);
