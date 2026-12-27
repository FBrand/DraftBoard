/**
 * A file of the old local app, for somebody whose work is in the database: what
 * was changed there, laid over the published documents it belongs to, in the
 * shape of a backup, so that it goes through the same list of places.
 */
import { fromOldLocal } from './oldLocal';
import { readLive } from '../data/everything';
import { boardFields, seasonFields } from '../data/fieldNames';
import { viewerLayer } from '../data/viewerLayer';
import { repository } from '../data/repository';

const ENTRIES = /^boards\/([^/]+)\/entries$/;
const REMARKS = /^evaluations\/[^/]+\/remarks$/;

/** The mark of a visitor's own, which published would hide the thing from every expert. */
const unmarked = (doc, fields) => {
    const { [fields.map.madeHere]: _mine, ...rest } = doc;
    return rest;
};

/** Both sets of remarks, season by season and kind by kind: nothing written since is lost. */
function together(now = {}, then = {}) {
    const out = structuredClone(now);
    Object.entries(then).forEach(([season, kinds]) => {
        Object.entries(kinds).forEach(([kind, list]) => {
            const held = ((out[season] ??= {})[kind] ??= []);
            const said = new Set(held.map(r => r.t));
            held.push(...list.filter(r => !said.has(r.t)));
        });
    });
    return out;
}

export async function oldAsBackup(parsed) {
    const me = repository.identity();
    // Live, not the saved copy: a remark written since that copy would be lost under this.
    const { data: published } = await readLive();
    const { own, drafts, settings, unsure } = fromOldLocal(parsed.data, published, me);
    const data = {};
    Object.entries(own).forEach(([path, docs]) => {
        const board = ENTRIES.exec(path)?.[1];
        if (path === 'seasons') {
            data.seasons = Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, unmarked(d, seasonFields)]));
        } else if (path === 'boards') {
            data.boards = {
                ...data.boards,
                ...Object.fromEntries(Object.entries(docs).map(([id, d]) => [id,
                    { ...unmarked(d, boardFields), [boardFields.map.visibility]: 'expert' }])),
            };
        } else if (board && published.boards?.[board]) {
            data.boards = { [board]: published.boards[board], ...data.boards };
            data[path] = Object.fromEntries(Object.entries(docs).map(([id, doc]) => {
                const there = published[path]?.[id];
                return [id, there ? viewerLayer.read(path, there, doc) : doc];
            }));
        } else if (REMARKS.test(path)) {
            data[path] = Object.fromEntries(Object.entries(docs).map(([voice, doc]) => [voice, together(published[path]?.[voice], doc)]));
        } else {
            data[path] = docs;
        }
    });
    return {
        format: 'draftboard-session', version: 2, oldLocal: true, unsure,
        exportedAt: parsed.exportedAt, owner: { id: me }, data, drafts, settings,
    };
}
