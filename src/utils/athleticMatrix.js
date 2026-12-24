/**
 * Athletic Matrix scores: a measurement of the player, not one analyst's
 * opinion of him, so they live on his record (see playerRegistry.js) and are
 * the same on every board. Reading or writing them needs his id.
 */
import { factsFor, setFacts } from './playerRegistry';

const FIELD = { total: 'athleticMatrixTotal', position: 'athleticMatrixPosition' };

/** `{ total, position }` for a player, or nulls when nothing is recorded. */
export function getScores(id) {
    const facts = id ? factsFor(id) : null;
    return { total: facts?.athleticMatrixTotal ?? null, position: facts?.athleticMatrixPosition ?? null };
}

/** Merges one field; passing null clears it. */
export function setScore(id, field, value) {
    if (id && FIELD[field]) setFacts(id, { [FIELD[field]]: value });
}
