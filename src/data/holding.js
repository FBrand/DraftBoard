/**
 * A role one person holds at a time: the draft lead, and the maintainers of the
 * consensus board and of each official chart (SPEC §6). The document names the
 * holder in `o`; null or no document means unheld.
 */
import { repository } from './repository';

export const MAINTAINERS = 'maintainers';
export const roleId = (seasonId, key) => `${seasonId}_${key}`;

// The only writes of a role record and of the draft state: the fields named.
export const saveHeld = (collection, id, doc, opts) =>
    repository.commitMany([{ collection, id, doc, merge: true }], opts);
export const removeHeld = (collection, id, opts) => repository.remove(collection, id, opts);

export const holderOf = (collection, id) => repository.get(collection, id)?.o ?? null;

export function iHold(collection, id) {
    const me = repository.identity();
    return !!me && holderOf(collection, id) === me;
}

/** Whether this person may publish under the key. */
export const maintains = (seasonId, key) => iHold(MAINTAINERS, roleId(seasonId, key));

/** Hears of every role taken or given up while it listens. */
export function followMaintainers(fn) {
    let stop = null, left = false;
    repository.ready(MAINTAINERS).then(() => {
        if (!left) { stop = repository.follow(MAINTAINERS, fn); fn(); }
    }, () => {});
    return () => { left = true; stop?.(); };
}

// A claim or release the store has not answered yet.
const waiting = new Map();

/** 'claim', 'release' or null: what has been asked for and not yet confirmed. */
export const pendingOn = (collection, id) => waiting.get(`${collection}/${id}`) ?? null;

function hand(collection, id, holder, asked, onSettled) {
    const key = `${collection}/${id}`;
    waiting.set(key, asked);
    const done = () => { waiting.delete(key); onSettled?.(); };
    // `o` and nothing else: a stale copy of the rest must not be carried back.
    saveHeld(collection, id, { o: holder })
        .finally(() => {
            if (!repository.isQueued(collection, id)) { done(); return; }
            // Not reached yet, so still only asked for until the retry lands.
            const stop = repository.onSyncChange(() => {
                if (!repository.isQueued(collection, id)) { stop(); done(); }
            });
        });
}

/** Takes an unheld role. A holder who has lost his access may be replaced. */
export function claim(collection, id, onSettled, { revoked = () => false, before = () => {} } = {}) {
    const me = repository.identity();
    if (!me) return false;
    const held = holderOf(collection, id);
    if (held && held !== me && !revoked(held)) return false;
    before();
    hand(collection, id, me, 'claim', onSettled);
    return true;
}

/** Gives a role up. The holder may, and an admin for somebody who is away. */
export function release(collection, id, onSettled, { asAdmin = false } = {}) {
    const me = repository.identity();
    if (!me || (holderOf(collection, id) !== me && !asAdmin)) return false;
    hand(collection, id, null, 'release', onSettled);
    return true;
}
