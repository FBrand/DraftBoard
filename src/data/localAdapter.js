/**
 * The local build's own data: one record per document in this browser's store
 * (deviceStore.js), under the collection's path.
 *
 * A write never fails here. Where the browser cannot keep it, the store says so
 * and holds the change for another try.
 */
import { prefixedId } from '../utils/ids';
import './storagePrefix';
import { device } from './device';
import { hydrateIfEmpty } from './hydrate';

const AREA = 'local';
/**
 * Who the local store thinks you are.
 *
 * A constant, because there is nobody else here. localStorage is one browser
 * and one person; there is no sign-in to distinguish a second one and nothing
 * for an ownership check to protect against. Boards written here carry it as
 * their owner so the same code path works on both backends, and it simply
 * never means anything locally.
 */
const LOCAL_IDENTITY = 'local';

const readAll = collection => device.collection(AREA, collection);

/** The changes of one call, as the store takes them. A merge changes the fields it names, as Firestore does. */
function records(items) {
    const held = new Map();
    items.forEach(({ path, id, doc, merge }) => {
        const key = [AREA, path, id];
        const before = held.get(JSON.stringify(key))?.doc ?? device.get(AREA, path, id);
        held.set(JSON.stringify(key), doc === null ? { key, gone: true }
            : { key, doc: merge ? { ...(before ?? {}), ...doc } : doc });
    });
    return [...held.values()];
}

/** @type {import('./types').Adapter} */
export const localAdapter = {
    name: 'local',

    /** A new browser is filled from the snapshot the build ships. */
    start() {
        return hydrateIfEmpty(this);
    },

    /**
     * Every collection this store holds.
     *
     * So a caller can ask whether the store is EMPTY without guessing at a
     * collection name — which is the one question hydration turns on, and the
     * question every seeding bug on this project answered wrongly by asking
     * about boards instead.
     */
    collections() {
        return device.collections(AREA);
    },

    /**
     * WHO is acting, and WHAT a new author's id should be — both answered by
     * the adapter, because both are things only the backend knows.
     *
     * On Firebase an author IS the signed-in person: the record is keyed by
     * his uid, so `newAuthorId` hands back that uid and a rule can check
     * "is this author me" against the token without reading anything. Here
     * there is no auth and no uid, so an author is what it has always been —
     * a display label with a generated id, several of which can coexist
     * (Dan, Ryan, consensus). Keeping that decision behind the seam is what
     * lets boardRegistry create an author the same way on both backends.
     *
     * `taken` comes from the caller because uniqueness is checked against a
     * collection the caller already has loaded; the adapter decides the id's
     * SHAPE, not what is in the store.
     */
    identity() {
        return LOCAL_IDENTITY;
    },

    newAuthorId(taken) {
        return prefixedId('a', taken);
    },

    // Async by contract, so callers are written against the interface a network
    // will have rather than the one this happens to be.
    async load(collection) {
        return readAll(collection);
    },

    /**
     * The same read, synchronously — which only a local store can offer.
     *
     * The repository uses it to fill a collection that a synchronous read
     * reaches first, which happens on the roster import path: it resolves
     * players while parsing, and without this it would see an empty registry
     * and mint a second record for every one of them.
     *
     * A remote adapter will not have this method, and that is the point. Its
     * absence is what forces callers onto `ready()` rather than letting them
     * quietly read nothing.
     */
    loadSync(collection) {
        return readAll(collection);
    },

    async set(collection, id, doc) {
        await device.write(records([{ path: collection, id, doc }]));
    },

    async remove(collection, id) {
        await device.write(records([{ path: collection, id, doc: null }]));
    },

    /** Several documents at once, so a batch is one write rather than N. */
    async commit(collection, changes) {
        await device.write(records(changes.map(c => ({ ...c, path: collection }))));
    },

    /** Like commit(), but items may span different collections. */
    async commitMany(items) {
        await device.write(records(items));
    },

    async clear(collection) {
        await device.write(Object.keys(readAll(collection)).map(id => ({ key: [AREA, collection, id], gone: true })));
    },
};
