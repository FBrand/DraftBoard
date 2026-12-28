/**
 * How what somebody keeps in their browser lies over the published data.
 *
 * A season they made themselves gives way once the published one with the same
 * id is there, and shows again if that goes. A published board is the experts'
 * alone, record and entries: a visitor changes a copy (SPEC §6), so whatever
 * lies here over a published board is stale.
 *
 * Works on documents as they are stored, so it needs no more than their field
 * names.
 */
import { seasonFields } from './fieldNames';

const ENTRIES = /^boards\/([^/]+)\/entries$/;

export const viewerLayer = {
    /** Whether the published document takes the place of this person's own. */
    covered(path, mine, theirs) {
        if (path === 'seasons') {
            return !!mine[seasonFields.map.madeHere] && theirs[seasonFields.map.status] !== 'scrapped';
        }
        return path === 'boards';
    },

    /** Whether nothing of this person's own shows in a collection. */
    closed(path, published) {
        const board = ENTRIES.exec(path)?.[1];
        return !!board && !!published('boards')?.[board];
    },
};
