/**
 * How what somebody keeps in their browser lies over the published data.
 *
 * A season they made themselves gives way once the published one with the same
 * id is there, and shows again if that goes. A published board's record always
 * wins: a visitor writes none, so a copy of one is only ever stale. A board
 * entry is laid over the published one part by part: only what they changed is
 * theirs, so a player they merely tagged keeps the experts' place.
 *
 * Works on documents as they are stored, so it needs no more than their field
 * names.
 */
import { entryFields, seasonFields } from './fieldNames';

const e = entryFields.map;
/** Where he stands is one part. */
const PLACE = [e.round, e.tier, e.withinGroup, e.cleared];
const isEntries = path => /^boards\/[^/]+\/entries$/.test(path);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const viewerLayer = {
    /** Whether the published document takes the place of this person's own. */
    covered(path, mine, theirs) {
        if (path === 'seasons') {
            return !!mine[seasonFields.map.madeHere] && theirs[seasonFields.map.status] !== 'scrapped';
        }
        return path === 'boards';
    },

    /** What is shown where both hold a document. */
    read(path, theirs, mine) {
        if (!theirs || !isEntries(path)) return mine;
        const out = { ...theirs };
        Object.entries(mine).forEach(([field, value]) => {
            if (value === null) delete out[field]; else out[field] = value;
        });
        return out;
    },

    /** What is kept of a document this person wrote. */
    write(path, doc, theirs) {
        if (!theirs || !isEntries(path)) return doc;
        const out = {};
        const changed = field => !same(doc[field], theirs[field]);
        new Set([...Object.keys(doc), ...Object.keys(theirs)]).forEach((field) => {
            if (field === e.updatedAt || PLACE.includes(field) || !changed(field)) return;
            // Every entry is written with a position; leaving it out is not clearing it.
            if (field === e.position && doc[field] === undefined) return;
            out[field] = doc[field] ?? null;
        });
        if (PLACE.some(changed)) PLACE.forEach((field) => { out[field] = doc[field] ?? null; });
        return out;
    },
};
