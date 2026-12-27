/** A season's setup documents, `seasons/{id}/setup/{marker|cast}`: the one place that writes them. */
import { repository } from './repository';

export const setupPath = (seasonId) => `seasons/${seasonId ?? '_'}/setup`;

/** A null `doc` removes one. */
export const writeSetup = (seasonId, id, doc, { merge } = {}) =>
    repository.commitMany([{ collection: setupPath(seasonId), id, doc, merge }]);
