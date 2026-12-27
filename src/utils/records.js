/** Reading and writing the season, board and author records. */
import { authorFields, boardFields, only, seasonFields } from '../data/fieldNames';
import { isSettingKey } from './appStorage';
import { prefixedId } from './ids';
import { repository } from '../data/repository';

/**
 * These three collections are tiny, and they were the last ones still writing
 * `createdAt` in full and stating their own id in the body — the rule every
 * other collection follows. Small, but a rule with an exception is a rule
 * somebody has to remember.
 */
const READ = {
    season: (id, doc) => (doc ? { ...seasonFields.fat(doc), id } : null),
    board: (id, doc) => (doc ? { ...boardFields.fat(doc), id } : null),
    author: (id, doc) => (doc ? { ...authorFields.fat(doc), id } : null),
};

export const allOf = (collection, kind) => Object.entries(repository.docs(collection) ?? {})
    .map(([id, doc]) => READ[kind](id, doc))
    .filter(Boolean);

export const oneOf = (collection, kind, id) => READ[kind](id, repository.get(collection, id));

/** Written without the id — the key says it — and with short field names. */
export const write = (collection, fields, record) => {
    const { id, ...rest } = record;
    return repository.set(collection, id, fields.lean(rest));
};

/** The fields named, nothing else. */
export const patch = (collection, fields, id, changes) =>
    repository.commit(collection, [{ id, doc: fields.lean(changes), merge: true }]);

/** The same, for a batch that must land with something else. */
export const item = (collection, fields, id, changes) =>
    ({ collection, id, doc: fields.lean(changes), merge: true });

export const SEASONS = 'seasons';

export const AUTHORS = 'authors';

/**
 * Display names, readable by ANYBODY — unlike `authors`, which carries the
 * person's real email and must stay expert-only. See voiceName below.
 */
export const AUTHOR_NAMES = 'author_names';

export const BOARDS_COLLECTION = 'boards';

/**
 * Who may act as an expert. Existence is the permission — there is no flag
 * inside — and it is keyed by email because an invite has to exist before
 * its person does. See firestore.rules and utils/auth.js; nothing in this
 * module reads it to decide anything, it is written here only so the shipped
 * placeholders show up as experts who can be revoked.
 */
export const EMAIL2AUTHOR = 'email2author';

/**
 * A new id, checked against the collection it is joining.
 *
 * Boards, authors and seasons are a handful of records each and always loaded,
 * so the set is free to build. See utils/ids.js for why the check matters more
 * than the length.
 */
const COLLECTION_FOR = { b: BOARDS_COLLECTION, a: AUTHORS, s: SEASONS };

export const newId = (prefix) => prefixedId(
    prefix,
    new Set(repository.all(COLLECTION_FOR[prefix] ?? '').map(d => d.id)),
);

export const SETTINGS = 'settings';

// `f`: the file a seeded board was filled from.
const BOARD_KEYS = new Set([...Object.values(boardFields.map), 'f']);
const SEASON_KEYS = new Set(Object.values(seasonFields.map));
const SHOW_KEYS = new Set(['s', 'f', 'by', 'at']);

/** Seasons as stored, from a file. */
export const putSeasons = docs => repository.commit(SEASONS,
    Object.entries(docs).map(([id, doc]) => ({ id, doc: only(doc, SEASON_KEYS) })));

/** A board the database lacks, as stored, held by `holder`. */
export const createStoredBoard = (id, stored, holder) => repository.commit(BOARDS_COLLECTION,
    [{ id, doc: { ...only(stored, BOARD_KEYS), [boardFields.map.ownerId]: holder } }]);

export const holdBoard = (id, holder) => patch(BOARDS_COLLECTION, boardFields, id, { ownerId: holder });

export const setSetting = (id, doc, { merge } = {}) => repository.commit(SETTINGS, [{ id, doc, merge }]);

/** Settings as stored, from a file. */
export const putSettings = docs => repository.commit(SETTINGS, Object.entries(docs)
    .filter(([id]) => id === 'app' || id === 'show')
    .map(([id, doc]) => ({
        id,
        doc: id === 'show' ? only(doc, SHOW_KEYS)
            : Object.fromEntries(Object.entries(doc).filter(([k]) => isSettingKey(k))),
    })));
