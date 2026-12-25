/** The people: author records, published names, invites and admins. */
import { AUTHORS, AUTHOR_NAMES, EMAIL2AUTHOR, allOf, oneOf, write } from './records';
import { authorFields } from '../data/fieldNames';
import { repository } from '../data/repository';

/**
 * A person, by id. The one lookup a caller needs to turn a remark's voice
 * into a name, without going through a board to get there.
 *
 * Null for an id nobody has a record for — a placeholder author on a project
 * seeded before that person existed, or an expert who has not signed in here.
 * Callers must label that case rather than showing a raw id.
 */
export function authorById(id) {
    return id ? oneOf(AUTHORS, 'author', id) : null;
}

/**
 * A voice's display name, readable by ANYBODY.
 *
 * `authors` is not world-readable and must not become so: the record carries
 * the person's real email, and this app is deployed to a public URL for named
 * people whose colleagues are also named people. A rules comment justified that
 * restriction with "nothing viewer-facing needs an author" — which was true
 * when it was written and stopped being true the moment the player card started
 * grouping remarks by author. Measured: every remark by every analyst rendered
 * as "Unattributed" to the entire audience, which is most of what the card is
 * for.
 *
 * So the NAME is published separately and the email never leaves `authors`.
 * Nothing sensitive is in here, no existing document changes visibility, and
 * there is nothing to migrate — an author record already written keeps its
 * email private, and its owner's next sign-in publishes his name.
 */
export function voiceName(id) {
    if (!id) return null;
    const published = repository.get(AUTHOR_NAMES, id)?.n;
    if (published) return published;
    // An expert reading his colleagues can see the author record itself, so he
    // gets a name even before they have published one.
    return authorById(id)?.name ?? null;
}

/** Loads the published names, so a synchronous read can answer for them. */
export const openAuthorNames = () => repository.ready(AUTHOR_NAMES);

export function authorOf(board) {
    return board?.authorId ? oneOf(AUTHORS, 'author', board.authorId) : null;
}

export function renameAuthor(id, name) {
    const author = oneOf(AUTHORS, 'author', id);
    const next = String(name ?? '').trim();
    if (!author || !next || next === author.name) return false;
    write(AUTHORS, authorFields, { ...author, name: next });
    return true;
}

/**
 * Loads the invite list into the cache, for deciding what to OFFER.
 *
 * Expert-only, because the rules are: any signed-in Google account may read
 * its own entry, and nobody reads the whole collection until he is an expert
 * himself. A viewer's read is refused, which the repository records as a
 * failed load rather than an empty one (store.readiness().failed) —
 * and `ownerRevokedLocally` below treats both the same way anyway, so a
 * refusal degrades to "don't know", not to "everybody is revoked".
 */
export function openInvites() {
    return repository.ready(EMAIL2AUTHOR);
}

const ADMINS = 'admins';

/** Hears of every admin made or unmade while it listens. */
export function followAdmins(fn) {
    let stop = null, left = false;
    repository.ready(ADMINS).then(() => { if (!left) { stop = repository.follow(ADMINS, fn); fn(); } }, () => {});
    return () => { left = true; stop?.(); };
}

export const isAdminEmail = email => !!repository.get(ADMINS, String(email ?? '').trim().toLowerCase());

/** Hears of every invite written or taken back while it listens. */
export function followInvites(fn) {
    // Followed only once read: a snapshot of an unread collection is dropped.
    let stop = null, left = false;
    openInvites().then(() => { if (!left) { stop = repository.follow(EMAIL2AUTHOR, fn); fn(); } }, () => {});
    return () => { left = true; stop?.(); };
}

/**
 * Whether this uid's access has been revoked, answered from cache.
 *
 * The same question firestore.rules' `ownerRevoked()` asks, and deliberately
 * NOT the same answer: this one is for deciding whether to draw a button. The
 * rules decide whether the write lands, and they re-ask against live data
 * every time. Keeping the cheap copy here is what stops the expensive rules
 * branch being evaluated on speculative claims — it runs on real attempts
 * only — but nothing may ever substitute it for the real check. See the note
 * at the top of firestore.rules about canEdit().
 *
 * Every uncertain case answers FALSE, and that is the harmless direction: a
 * button that fails to appear hides an option until the next load, where a
 * button wrongly appearing would produce a permission error the person
 * cannot act on. Not loaded yet, load refused, an author with no stored
 * address, an author record that never got written — all of them mean "no
 * reason to think he is revoked".
 *
 * An EMPTY invite set counts as unknown rather than "nobody is invited". It
 * cannot be genuinely empty here: only an expert asks, and an expert has an
 * invite by definition, so empty means unloaded or refused.
 */
export function ownerRevokedLocally(ownerId) {
    if (!ownerId) return false;
    if (repository.loadFailed(EMAIL2AUTHOR)) return false;
    const invites = repository.docs(EMAIL2AUTHOR);
    if (!invites || !Object.keys(invites).length) return false;
    const email = oneOf(AUTHORS, 'author', ownerId)?.email;
    if (!email) return false;
    return !Object.prototype.hasOwnProperty.call(invites, String(email).trim().toLowerCase());
}

/** Whether the person at this screen is an admin. One person, locally, who may do everything. */
export async function amAdmin() {
    if (!repository.isLive()) return true;
    await repository.ready(ADMINS);
    return isAdminEmail(oneOf(AUTHORS, 'author', repository.identity())?.email);
}

/** Reads who is there and who is still invited, which only an expert may. */
export const openPeople = () => Promise.all([repository.reread(AUTHORS), repository.ready(EMAIL2AUTHOR)]);

export const revokedOwnerIds = () => allOf(AUTHORS, 'author').map(a => a.id).filter(ownerRevokedLocally);

/** An owner with no author record, who can never be seen to be revoked. */
export const unknownOwner = ownerId => !oneOf(AUTHORS, 'author', ownerId);

/**
 * Marks an author as revoked, or puts the mark back.
 *
 * INFORMATIONAL ONLY. Nothing anywhere decides access from this — the rules
 * never read it, and `isExpert()` asks about the email2author invite and
 * nothing else. It exists so the interface can say somebody was revoked
 * instead of having him silently vanish from the list, and so a record that
 * outlives its access still says what happened to it. Deleting the invite is
 * what revokes; this is the label on the result.
 */
export async function markAuthorDeactivated(authorId, deactivated = true) {
    const author = oneOf(AUTHORS, 'author', authorId);
    if (!author) return { ok: false, reason: 'not-found' };
    await write(AUTHORS, authorFields, { ...author, deactivated: deactivated || null });
    return { ok: true };
}
