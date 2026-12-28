/**
 * A file of the old local app, for somebody whose work is in the database: what
 * was changed there, laid over the published documents it belongs to, in the
 * shape of a backup, so that it goes through the same list of places.
 */
import { fromOldLocal, playersOf } from './oldLocal';
import { readLive } from '../data/everything';
import { boardFields, seasonFields } from '../data/fieldNames';
import { viewerLayer } from '../data/viewerLayer';
import { repository } from '../data/repository';
import { isPlayer } from './reviewRow';
import { byId, rename, setFacts } from './playerRegistry';
import { ensureAllPlayers } from './seasonPlayers';
import { twinOf } from './matchPlayer';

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

/** Who in an old file has to be asked about, and the players to choose among. */
export async function oldQuestions(parsed) {
    const { data: published } = await readLive();
    if (!Object.keys(published.players ?? {}).length) throw new Error('The published players could not be read.');
    const { questions, corrections, removed } = fromOldLocal(parsed.data, published, repository.identity());
    return { rows: questions, players: playersOf(published), published, offers: { corrections, removed } };
}

/** What a visitor may tick, once everybody has been answered: from what oldQuestions read. */
export function oldOffers(parsed, published, choices) {
    const { corrections, removed } = fromOldLocal(parsed.data, published, repository.identity(), choices);
    return { corrections, removed };
}

/** A review's outcome as fromOldLocal takes it; a row that is gone was left out. */
export const choicesOf = (rows, reviewed) => Object.fromEntries(rows.map(({ at }) => {
    const review = reviewed.find(r => r.at === at)?.review;
    if (!review) return [at, null];
    return [at, isPlayer(review) ? review.choice : review.fields];
}));

const CALLED = { athleticMatrixTotal: 'athletic matrix total', athleticMatrixPosition: 'athletic matrix by position' };

/** A correction in words, for whoever is to tick it. */
export const inWords = ({ name, changes, was }) => `${name}: ${Object.entries(changes)
    .map(([k, v]) => `${CALLED[k] ?? k} ${was?.[k] || 'none'} to ${v}`).join(', ')}`;

/**
 * Makes the corrections somebody ticked, through the registry. A rename that would
 * leave two players nobody could tell apart is not made: returns their names.
 */
export async function correctPlayers(list) {
    await ensureAllPlayers();
    const alike = [];
    list.forEach(({ id, name, changes }) => {
        const before = byId(id);
        if (!before) return;
        const { athleticMatrixTotal, athleticMatrixPosition, ...identity } = changes;
        if (Object.keys(identity).length) {
            if (twinOf(id, { ...before, ...identity })) alike.push(name);
            else rename(id, identity);
        }
        const scores = Object.fromEntries(Object.entries({ athleticMatrixTotal, athleticMatrixPosition })
            .filter(([, v]) => v != null));
        if (Object.keys(scores).length) setFacts(id, scores);
    });
    return alike;
}

export async function oldAsBackup(parsed, choices) {
    const me = repository.identity();
    // Live, not the saved copy: a remark written since that copy would be lost under this.
    const { data: published } = await readLive();
    const { own, drafts, settings, questions, added, removed, corrections } = fromOldLocal(parsed.data, published, me, choices);
    if (questions.length) throw new Error('The published players have changed meanwhile. Import the file again.');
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
        format: 'draftboard-session', version: 2, oldLocal: true, added, removed, corrections,
        exportedAt: parsed.exportedAt, owner: { id: me }, data, drafts, settings,
    };
}
