/**
 * Seasons, the people who build boards, and the boards themselves.
 *
 * A board used to BE its name. `BOARDS = ['consensus', 'dan', 'ryan']` was the
 * list, and the storage key was `scouting_overlay_v1__dan` — so the label and
 * the key were one string. Rename an analyst, replace one, or add a fourth,
 * and the work is either stranded under a dead key or silently reattributed to
 * whoever inherits the name. It is the same mistake the player data made, one
 * level up.
 *
 * So three things that were fused into that one string are separated:
 *
 *   An AUTHOR is a person, and persists across seasons. "Dan's 2026 board" and
 *   "Dan's 2027 board" are two boards by one man.
 *
 *   A BOARD belongs to one season and, usually, one author. Its `label` is
 *   display text and can be changed freely, because nothing keys on it. Its
 *   `slug` is stable and only exists so a link like `?board=dan` keeps working
 *   after a rename.
 *
 *   A SEASON is what makes a board an artifact. When a season is archived its
 *   boards freeze: the placements are the record of where somebody had a
 *   player at the time, and history does not get edited. What stays editable
 *   is the evaluation — the strengths, weaknesses and notes — because what you
 *   know about a player keeps growing after the board that ranked him is done.
 *
 * The consensus board has no author. It is derived from the others rather than
 * written by a person, and inventing somebody called Consensus to own it would
 * make "who said this" a lie.
 */
import { AUTHORS, AUTHOR_NAMES, BOARDS_COLLECTION, EMAIL2AUTHOR, SEASONS, SETTINGS, allOf, item, newId, oneOf, together, write } from './records';
import { MAINTAINERS } from '../data/holding';
import { boardFields } from '../data/fieldNames';
import { currentSeason, listSeasons, showSeason, viewedSeason, workingSeason } from './seasons';
import { openPeople, ownerRevokedLocally, revokedOwnerIds, unknownOwner } from './people';
import { repository } from '../data/repository';
import { asStored, entriesPath, entryItems, openBoardEntries, saidOn } from '../data/boardEntries';
import { markSeason } from './seasonPlayers';

/**
 * The queries that together answer "which boards may I see": the rules let
 * nobody list them all, because a private board's name is its owner's.
 */
function boardQueries() {
    const f = boardFields.map;
    const me = repository.identity();
    const list = [[f.authorId, null], [f.visibility, 'public']];
    if (me) list.push([f.ownerId, me]);
    if (repository.isExpert()) {
        list.push([f.visibility, 'expert'], [f.ownerId, null]);
        // A removed expert's private boards are every expert's to see.
        revokedOwnerIds().forEach(id => list.push([f.ownerId, id]));
    }
    return list;
}

/**
 * Registered on use: at import the repository may not exist yet. Whoever reads
 * the board list asks this first: it cannot be listed whole.
 */
export const askBoards = () => repository.adapter.queries?.(BOARDS_COLLECTION, boardQueries);

/** Reads the boards again: who is asking, or who is still invited, has changed. */
export async function refreshBoards() {
    if (repository.isExpert()) await openPeople();
    repository.adapter.requery?.(BOARDS_COLLECTION);
    await repository.reread(BOARDS_COLLECTION);
}

/**
 * Loads the records every board question is answered from. Loads only: an
 * unreachable store reads as an empty one, so nothing here may create anything.
 */
export async function openBoards() {
    askBoards();
    await Promise.all([
        repository.ready(SETTINGS),
        repository.ready(SEASONS),
        repository.ready(AUTHORS),
        repository.ready(BOARDS_COLLECTION),
        // Published names. One collection read, and without it every remark on
        // every player card reads "Unattributed" to anybody who is not an
        // expert — which is the audience.
        repository.ready(AUTHOR_NAMES),
        // Who maintains the shared board and the official charts.
        repository.ready(MAINTAINERS),
    ]);
}

/**
 * Whether this person may see a board. Stated once: the lists below apply it,
 * so Scouting, the Draft, UDFA and the player card cannot disagree.
 *
 * With no audience there is nobody to hide from. The database enforces the
 * same on a board's placements; this is what keeps the views from offering it.
 */
export function mayViewBoard(board) {
    // Made by a visitor in this browser: theirs to see, and nothing to an expert.
    if (board.madeHere) return !repository.isExpert();
    if (!board.authorId || !repository.canSignIn()) return true;
    // An orphaned board is every expert's to see (SPEC §6).
    if (!board.ownerId && repository.isExpert()) return true;
    const visibility = board.visibility ?? 'expert';
    if (visibility === 'public') return true;
    if (visibility === 'expert') return repository.isExpert();
    // A removed expert's private boards are every expert's to see.
    if (repository.isExpert() && ownerRevokedLocally(board.ownerId)) return true;
    return !!board.ownerId && board.ownerId === repository.identity();
}

/**
 * The season's boards this person may see, in display order; the viewed season
 * unless another is named. `all` is for bookkeeping that must
 * count every board, never for showing one.
 */
export function listBoards(seasonId = null, { all = false } = {}) {
    const season = seasonId ?? viewedSeason()?.id ?? null;
    // Read and sorted here rather than by the repository: the store's fields
    // are `r` and `s`, so a query naming `order` would order by nothing and a
    // filter on `seasonId` would match nothing.
    return allOf(BOARDS_COLLECTION, 'board')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .filter(b => (season == null || b.seasonId === season) && (all || mayViewBoard(b)));
}

/** Every board ever, newest season first — a player card reaches back here. */
export function allBoards({ all = false } = {}) {
    const rank = new Map(listSeasons().map((s, i) => [s.id, i]));
    const scrapped = new Set(listSeasons({ all: true }).filter(s => s.status === 'scrapped').map(s => s.id));
    return allOf(BOARDS_COLLECTION, 'board')
        .filter(b => all || (!scrapped.has(b.seasonId) && mayViewBoard(b))).sort((a, b) => (
        (rank.get(a.seasonId) ?? 99) - (rank.get(b.seasonId) ?? 99) || (a.order ?? 0) - (b.order ?? 0)
    ));
}

export function boardById(id) {
    return oneOf(BOARDS_COLLECTION, 'board', id);
}

/** The board a `?board=` link means. Falls back to the first of the season. */
export function boardBySlug(slug) {
    const boards = listBoards();
    return boards.find(b => b.slug === slug) ?? boards[0] ?? null;
}

/**
 * A board in an archived season is a record of what somebody thought at the
 * time. Placements — the tier and the order — are frozen. Evaluations are not;
 * see the note at the top.
 *
 * Nothing stores "frozen": it follows from which season is whose. A personal
 * board is open while its author works in its season; a shared one until the
 * show has moved past it. So rolling back, or starting a year again, reopens
 * them without anything being rewritten.
 */
export function isFrozen(board) {
    if (!board) return false;
    if (board.authorId) return board.seasonId !== workingSeason()?.id;
    const season = oneOf(SEASONS, 'season', board.seasonId);
    return !!season && season.year < (showSeason()?.year ?? season.year);
}

/**
 * Whether what is on screen can be changed.
 *
 * An archived season is a record: the roster as it finished, the draft as it
 * happened, the boards as they were left. Opening one is worth doing — that is
 * why they are kept rather than deleted — and editing one is not, because
 * every number in it is an answer to "what did we think at the time".
 *
 * Evaluations are the exception and are handled separately; what you know
 * about a player keeps growing after the board that ranked him is done.
 */
export function renameBoard(id, label) {
    const board = boardById(id);
    const next = String(label ?? '').trim();
    if (!board || !next || next === board.label) return false;
    // The slug is deliberately untouched: it is what existing links say.
    write(BOARDS_COLLECTION, boardFields, { ...board, label: next });
    return true;
}

const VISIBILITIES = new Set(['private', 'expert', 'public']);

/**
 * Changes who can see a board's ENTRIES (not the board record itself, which
 * is always metadata-visible — see firestore.rules' boardVisible()). Only
 * meaningful for a personal board: a shared (author-less) board is always
 * public regardless of what is stored here, enforced server-side too, so
 * this refuses to touch one rather than write a value nothing will honor.
 */
export function setBoardVisibility(id, visibility) {
    const board = boardById(id);
    if (!board || !board.authorId) return false;
    if (!VISIBILITIES.has(visibility) || visibility === board.visibility) return false;
    write(BOARDS_COLLECTION, boardFields, { ...board, visibility });
    return true;
}

/**
 * The record of a board, made or copied by `maker`. Its author holds it where
 * that is the maker, else nobody does. `madeHere`: in a visitor's browser.
 * `from`: the record it is a copy of, whose other fields stay as they are.
 */
export function boardRecord({ from, maker, madeHere, ...fields }) {
    const authorId = fields.authorId ?? null;
    return {
        ...(from ?? {
            // A personal board is work in progress for most of a season: showing it
            // to everybody is the later choice. A shared one has nobody to hide from.
            visibility: authorId ? 'expert' : 'public',
            createdAt: new Date().toISOString(),
        }),
        ...fields,
        authorId,
        ownerId: authorId && authorId === maker ? maker : null,
        ...(madeHere ? { madeHere: true } : {}),
    };
}

// A transaction takes 500 writes, and the board is one of them.
const MOST_ENTRIES = 499;

/**
 * A new board, filled from another (`copyOf`), from reviewed rows (`entries`) or
 * not at all. An expert's is for the author named, held by them where that is the
 * expert, else by nobody; without one it is the shared board. A visitor's is
 * their own.
 */
export async function createBoard({ label, authorId = null, visibility, copyOf = null, entries = [] } = {}) {
    const name = String(label ?? '').trim();
    if (!name) return null;

    const season = currentSeason();
    if (!season) return null;

    const expert = repository.isExpert();
    const me = repository.identity();
    if (!expert && !me) throw new Error('The app is not ready yet. Try again in a moment.');
    const author = expert ? authorId : me;

    let filled = asStored(entries);
    if (copyOf) {
        await openBoardEntries([copyOf]);
        if (repository.loadFailed(entriesPath(copyOf))) throw new Error('That board could not be read. Nothing was changed.');
        filled = saidOn(copyOf);
    }
    const count = Object.keys(filled).length;
    if (expert && count > MOST_ENTRIES) {
        throw new Error(`A new board can take ${MOST_ENTRIES} players with a place or a tag, and this has ${count}. Nothing was changed.`);
    }

    // Deleted ones keep theirs: a restore brings one back.
    const taken = new Set(Object.values(repository.docs(BOARDS_COLLECTION) ?? {}).map(doc => boardFields.fat(doc).slug));
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;

    const board = boardRecord({
        id: newId('b'),
        slug,
        label: name,
        authorId: author,
        maker: me,
        ...(visibility ? { visibility } : {}),
        seasonId: season.id,
        madeHere: !expert,
        ...(count ? { entriesStampedAt: Date.now() } : {}),
        order: listBoards(season.id, { all: true }).length,
    });
    const { id, ...fields } = board;
    await together([item(BOARDS_COLLECTION, boardFields, id, fields), ...entryItems(id, filled)]);
    // Whoever a board holds is in its season's pool.
    markSeason(Object.keys(filled), season.id, { cast: true });
    return board;
}

/** Whether a board is this person's own to delete: theirs by authorship, and held by them. */
export const isOwnBoard = board => !!board?.authorId
    && board.authorId === repository.identity() && board.ownerId === repository.identity();

/**
 * Deletes a board of one's own: its entries go and its record is marked, so that no
 * list shows it. Done with the database answering, or not at all.
 *
 * @returns {Promise<boolean>} false where it is not theirs to delete
 */
export async function deleteBoard(id) {
    const board = boardById(id);
    if (!isOwnBoard(board)) return false;
    const path = entriesPath(id);
    // What is there now, not what this page last saw.
    await repository.reread(path);
    if (repository.loadFailed(path)) throw new Error('The board could not be read. Nothing was changed.');
    const gone = entryItems(id, Object.fromEntries(Object.keys(repository.docs(path) ?? {}).map(player => [player, null])));
    const mark = item(BOARDS_COLLECTION, boardFields, id, { removed: true, entriesStampedAt: Date.now() });
    // The mark goes first: should a later part fail, the board is already out of the lists.
    await together([mark, ...gone.slice(0, MOST_ENTRIES)]);
    for (let i = MOST_ENTRIES; i < gone.length; i += MOST_ENTRIES) await together(gone.slice(i, i + MOST_ENTRIES));
    return true;
}

/**
 * Whether the season already has an author-less ("shared") board — the
 * guard for a "new consensus"-style action, so it offers/succeeds at most
 * once per season. Not specific to the literal consensus slug: ANY board
 * with no author is this kind, on purpose (see the file header) — this just
 * stops a second one being made by the guarded action.
 */
export function hasSharedBoard(seasonId = currentSeason()?.id) {
    return listBoards(seasonId, { all: true }).some(b => !b.authorId);
}

/**
 * Claims an orphaned personal board for `ownerId` — the caller's own uid,
 * always; this takes it as a parameter rather than asking auth.js itself
 * because boardRegistry is imported by permissions.js, which auth.js also
 * feeds, and importing auth.js back here would close that into a cycle.
 * Same shape createBoard's own ownerId param already uses.
 *
 * Only the BOARD changes now. An author used to carry an ownerId of its own
 * and had to move with it — two documents, two owners, which is why this
 * uses commitMany and why splitting them was a real hazard. An author no
 * longer has one: the record IS the person, keyed by his uid, so there is
 * nothing about him left to claim. Board ownership stays separate on
 * purpose — whose board it is (authorId) and who is holding it (ownerId) are
 * different questions, and a board changing hands does not make anybody a
 * different person.
 *
 * An already-owned board is refused here with a reason rather than left to
 * the rules layer's silent deny, though the rules refuse it independently
 * too — this is a courtesy, not the security boundary. The rules also refuse
 * a non-null owner on a SHARED (no-author) board outright, structurally, not
 * just via the `!board.authorId` check below.
 */
export async function claimBoard(id, ownerId, { admin = false } = {}) {
    if (!ownerId) return { ok: false, reason: 'not-signed-in' };
    const board = boardById(id);
    if (!board) return { ok: false, reason: 'not-found' };
    if (!board.authorId) return { ok: false, reason: 'shared' };
    // A held board is refused unless the man holding it has been revoked —
    // ownership is never stripped when somebody loses access, so his boards
    // stay his until claimed, and this is what makes them claimable. Asked
    // from cache, like everything else here; the rules re-derive it against
    // live data and refuse independently. Somebody's own board answers
    // 'owned' too: he cannot be revoked and be asking.
    if (board.ownerId && !ownerRevokedLocally(board.ownerId) && !(admin && unknownOwner(board.ownerId))) {
        return { ok: false, reason: 'owned' };
    }
    await write(BOARDS_COLLECTION, boardFields, { ...board, ownerId });
    return { ok: true };
}

/**
 * Releases ownership back to orphaned. Only the current owner may — checked
 * against the caller-supplied `ownerId` the same way the rules check
 * request.auth.uid. Never hands a board directly to somebody else; per
 * BUGS.md that has to pass through orphaned first, so this only ever writes
 * null, never another uid. Only the board moves — see claimBoard() for why
 * the author no longer travels with it.
 */
export async function orphanBoard(id, ownerId) {
    if (!ownerId) return { ok: false, reason: 'not-signed-in' };
    const board = boardById(id);
    if (!board) return { ok: false, reason: 'not-found' };
    if (board.ownerId !== ownerId) return { ok: false, reason: 'not-owner' };
    await write(BOARDS_COLLECTION, boardFields, { ...board, ownerId: null });
    return { ok: true };
}

/**
 * Keeps the board list current while a page is open.
 *
 * `boards` is FOUR documents, so watching it costs about as little as
 * watching anything can — and it is the collection whose staleness actually
 * showed: ownership, visibility and the list itself all live here, all three
 * changed meaning recently, and none of them was refreshed after boot. A
 * board somebody else claimed, hid, or created went on reading as it had
 * been until a reload, which is exactly how claiming a board that looked
 * unowned came as a surprise.
 *
 * It also earns its keep twice over, because `write()` sends whole
 * documents built from the cached copy: a live cache is what stops a board
 * write being assembled from a stale one.
 *
 * Returns an unsubscribe. A no-op on a store that cannot push — the local
 * adapter cannot change behind the app's back, so there is nothing to hear.
 */
export function followBoards(onChange) {
    askBoards();
    return repository.follow(BOARDS_COLLECTION, onChange);
}

/**
 * Whether `byOwnerId` may claim this board — for the interface only.
 *
 * Three ways a personal board is up for grabs, and only the third is new:
 * nobody has ever claimed it, or whoever held it released it (both `ownerId`
 * null), or the man holding it has been revoked. A SHARED board is never
 * claimable — there is no owner to be, which the rules enforce structurally
 * via ownershipWouldBeSafe rather than trusting this.
 */
export function boardClaimableBy(board, byOwnerId, { admin = false } = {}) {
    if (!byOwnerId || !board?.authorId) return false;
    if (!board.ownerId) return true;
    if (board.ownerId === byOwnerId) return false;
    return ownerRevokedLocally(board.ownerId) || (admin && unknownOwner(board.ownerId));
}
