/**
 * Who has been taken out of a season's pool, one document per player under his
 * id, so it can be listed and undone. Through the layered store: `shared()`
 * says "not answered yet" apart from "nothing here".
 */
import { store } from './appStore';

export const hiddenPath = (seasonId) => `seasons/${seasonId ?? '_'}/prospect_hidden`;

export function openProspects(seasonId) {
    return seasonId ? store.ready(hiddenPath(seasonId)) : Promise.resolve();
}

export const readHidden = (seasonId) => Object.keys(store.view(hiddenPath(seasonId)) ?? {});

export const writeHidden = (seasonId, playerId) =>
    store.write([{ collection: hiddenPath(seasonId), id: playerId, doc: { at: Date.now() } }]);

export const removeHidden = (seasonId, playerId) =>
    store.write([{ collection: hiddenPath(seasonId), id: playerId, doc: null }]);
