/** Reading and writing the season, board and author records. */
import { authorFields, boardFields, isRemovedBoard, only, seasonFields } from '../data/fieldNames';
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
    // A deleted board is nobody's to read: every list in the app comes through here.
    board: (id, doc) => (doc && !isRemovedBoard(doc) ? { ...boardFields.fat(doc), id } : null),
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

/** Who may invite and remove experts, keyed by email like the invites. */
export const ADMINS = 'admins';

/** Admin acts and a new author's record: done now or not at all, never left to be sent later. */
const now = items => repository.commitNow(items).catch((err) => {
    let why = err.message;
    if (err.unanswered) why = 'No answer from the database. It may have been done: close this and look again.';
    else if (err.code === 'permission-denied') why = 'The database did not allow it. Nothing was changed.';
    else if (err.code === 'unavailable') why = 'The database could not be reached. Nothing was changed.';
    throw Object.assign(new Error(why), { code: err.code, unanswered: err.unanswered });
});

/** A board and its entries: together, or nothing is written. A visitor's stays in their browser. */
export const together = items => (repository.isExpert() ? now(items) : repository.commitMany(items));

/**
 * Throws where the database cannot be reached: asked before something is cleared, so
 * that nothing destructive is left waiting to be sent. It writes nothing.
 */
export const serverThere = () => (repository.isExpert()
    ? now([{ collection: AUTHORS, id: repository.identity(), doc: {}, ifAbsent: true }])
    : Promise.resolve());

/** Takes a deleted board back into the lists. */
export const unremoveBoard = id => patch(BOARDS_COLLECTION, boardFields, id, { removed: false });

/** The label on an author whose access was taken or given back. Nothing decides by it. */
const label = (authorId, deactivated) => (authorId ? [item(AUTHORS, authorFields, authorId, { deactivated })] : []);

/** Who is in a season, uid -> true or false in one document: rules cannot list a collection. */
export const membersPath = seasonId => `seasons/${seasonId}/members`;
const MEMBERS = 'all';

const member = (seasonId, uid, isIn) =>
    ({ collection: membersPath(seasonId), id: MEMBERS, doc: { [uid]: isIn }, merge: true });

/** The list as stored now, or null where it could not be read. */
export async function readMembers(seasonId) {
    const path = membersPath(seasonId);
    await (repository.hasRead(path)
        ? repository.reread(path, { quiet: true })
        : repository.ready(path, { quiet: true })).catch(() => {});
    return repository.loadFailed(path) ? null : repository.get(path, MEMBERS) ?? {};
}

/** The app's own doing: done again at every opening where it is still missing. */
export const joinMembers = (seasonId, uid) =>
    repository.commit(membersPath(seasonId), [{ id: MEMBERS, doc: { [uid]: true }, merge: true }], { app: true });

/** An expert's working season and both lists, which change together. */
const move = (uid, from, to) => [
    ...(oneOf(AUTHORS, 'author', uid) ? [item(AUTHORS, authorFields, uid, { season: to, viewed: to })] : []),
    ...(from && from !== to ? [member(from, uid, false)] : []),
    member(to, uid, true),
];

export const moveToSeason = (uid, from, to) => repository.commitMany(move(uid, from, to));

/** Back to an earlier season, done now or not at all; `hide` takes the one left with it. */
export const leaveSeason = (uid, from, to, { hide }) => now([
    ...move(uid, from, to),
    ...(hide ? [item(SEASONS, seasonFields, from, { status: 'scrapped' })] : []),
]);

/** The season an expert looks at: stored now or not at all. */
export const saveViewed = (uid, viewed) => now([item(AUTHORS, authorFields, uid, { viewed })]);

/** False wherever they are listed, so that somebody removed holds no season. */
async function unlisted(uid) {
    if (!uid) return [];
    const lists = await Promise.all(allOf(SEASONS, 'season').map(async s => [s.id, await readMembers(s.id)]));
    // A list that cannot be read does not keep their access in place.
    return lists.filter(([, list]) => list?.[uid] === true).map(([id]) => member(id, uid, false));
}

/** An invite, for whoever has none; `authorId`: theirs, where they signed in before. */
export const invitePerson = (email, by, authorId) => now([
    { collection: EMAIL2AUTHOR, id: email, doc: { invitedBy: by, invitedAt: new Date().toISOString() }, ifAbsent: true },
    ...label(authorId, null),
]);

/** Takes the invite, and the admin entry with it so a later invite does not restore that. */
export const revokePerson = async (email, authorId) => now([
    { collection: EMAIL2AUTHOR, id: email, doc: null },
    { collection: ADMINS, id: email, doc: null },
    ...label(authorId, true),
    ...await unlisted(authorId),
]);

export const makeAdmin = (email, admin, by) => now([admin
    ? { collection: ADMINS, id: email, doc: { addedBy: by, addedAt: new Date().toISOString() }, ifAbsent: true }
    : { collection: ADMINS, id: email, doc: null }]);

/**
 * At sign-in, what is not stored yet or differs: the name anybody may read, and
 * the author record or its name. `held` and `published`: what is stored now.
 */
export const signInAuthor = (id, record, { held, published } = {}) => {
    const items = [
        published !== record.name && { collection: AUTHOR_NAMES, id, doc: { n: record.name } },
        !held && { collection: AUTHORS, id, doc: authorFields.lean(record), ifAbsent: true },
        held && held.name !== record.name && item(AUTHORS, authorFields, id, { name: record.name }),
    ].filter(Boolean);
    return items.length ? now(items) : Promise.resolve();
};

/** The name somebody gave themselves, in both places. Not queued: it could be sent later over a newer one. */
export const setName = (id, name) => now([
    { collection: AUTHOR_NAMES, id, doc: { n: name } },
    item(AUTHORS, authorFields, id, { name, nameChosen: true }),
]);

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

/** Fields of one document as stored, from a file: the rest of it stays. */
export const mergeStored = (collection, id, doc) => repository.commit(collection, [{ id, doc, merge: true }]);

/** What of a settings document a file may write. */
export const settingFields = (id, doc) => (id === 'show' ? only(doc, SHOW_KEYS)
    : Object.fromEntries(Object.entries(doc).filter(([k]) => isSettingKey(k))));

/** Settings as stored, from a file. */
export const putSettings = docs => repository.commit(SETTINGS, Object.entries(docs)
    .filter(([id]) => id === 'app' || id === 'show')
    .map(([id, doc]) => ({
        id,
        // A file holds some of the settings: the others stay.
        merge: true,
        doc: settingFields(id, doc),
    })));
