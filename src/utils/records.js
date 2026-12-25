/** Reading and writing the season, board and author records. */
import { authorFields, boardFields, seasonFields } from '../data/fieldNames';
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

/** `{collection, id, doc}` for commitMany — the lean-with-short-keys shape write() uses for one document. */
export const leaned = (collection, fields, record) => {
    const { id, ...rest } = record;
    return { collection, id, doc: fields.lean(rest) };
};
