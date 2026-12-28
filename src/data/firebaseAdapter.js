/**
 * The repository's store, backed by Firestore.
 *
 * The interface is deliberately the one `localAdapter` and `memoryAdapter`
 * already implement — see `types.js` — so nothing above this file changes.
 * What is worth saying is where Firestore is NOT like localStorage, because
 * each of those is somewhere the app can break.
 *
 * **No `loadSync`.** The single most important line in the file is the one
 * that is not here. Every synchronous read in the app is served by
 * localStorage's ability to answer instantly, and no network can. Its absence
 * is what forces callers onto `ready()` instead of silently reading an empty
 * collection — see the note in `memoryAdapter.js`, which exists to make that
 * failure appear on purpose rather than in production.
 *
 * **A collection is a path, not a key.** `boards/b1/entries` is three
 * segments, and Firestore reads it as collection / document / collection.
 * That is the point of the paths — see `docs/STORAGE.md` — and it is why a
 * rule can be written about one board. Paths with an even number of segments
 * are documents, not collections, and are rejected here rather than at the
 * SDK, which reports them as a type error some frames away.
 *
 * **A batch has a limit.** Firestore commits at most 500 writes at once, and
 * the app routinely exceeds it: seeding a board is 328 documents, seeding the
 * registry is 733. So `commit` chunks. The chunks are not atomic with each
 * other, which is honest — a half-written seed is recoverable because seeding
 * is idempotent, and the alternative is refusing to seed at all.
 *
 * **A document id is not stored in the document.** Same rule as everywhere
 * else in this app, and Firestore agrees: the id lives on the reference, not
 * in the fields, and does not count against the 1MB document limit.
 */
import { connect } from './firebaseApp';

/** Firestore alternates collection/document, so a collection has odd segments. */
export function isCollectionPath(path) {
    const segments = String(path ?? '').split('/').filter(Boolean);
    return segments.length > 0 && segments.length % 2 === 1;
}

/** Firestore's hard limit on one batched write. */
export const BATCH_LIMIT = 500;

export function chunk(items, size = BATCH_LIMIT) {
    const out = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}

function assertCollection(path) {
    if (!isCollectionPath(path)) {
        throw new Error(
            `"${path}" is not a collection path. Firestore alternates collection and document, `
            + 'so a collection has an odd number of segments — "boards/b1/entries", not "boards/b1".',
        );
    }
}

/**
 * With the connection down Firestore does not fail a read, it answers from its
 * cache, which on a first visit is empty. That is not an answer.
 */
const unanswered = snap => !!snap.metadata?.fromCache && snap.empty;
const notReached = () => Object.assign(new Error('The database could not be reached.'), { code: 'unavailable' });

// The answer that may have been lost on the way back.
const UNCLEAR = new Set(['unavailable', 'deadline-exceeded', 'unknown', 'internal', 'cancelled', 'aborted']);

/** Whether the server's document is as `item` would leave it. */
const holds = (snap, { doc }) => (doc === null ? !snap.exists()
    : snap.exists() && Object.entries(doc).every(([k, v]) => snap.data()[k] === v));

/**
 * @param {object}   [config]
 * @param {Function} [config.identity]  () => the signed-in uid, or null
 * @param {Function} [config.isExpert]  () => boolean
 */
export function createFirebaseAdapter({ identity = null, isExpert = null } = {}) {
    // Imported once, on the first call, and reused. The SDK is a large
    // dependency and a build that never talks to Firebase should never pay
    // for it.
    // Collections read through an `array-contains` filter: path -> [field, value].
    const scopes = new Map();
    const source = (fs, path) => {
        const all = fs.collection(fs.db, path);
        const scope = scopes.get(path);
        return scope ? fs.query(all, fs.where(scope[0], 'array-contains', scope[1])) : all;
    };
    // Collections the rules let nobody list whole: path -> () => [[field, value]],
    // one query each, the answers merged.
    const alternatives = new Map();
    const watching = new Set();
    const sources = (fs, path) => (alternatives.has(path)
        ? alternatives.get(path)().map(([field, value]) => fs.query(fs.collection(fs.db, path), fs.where(field, '==', value)))
        : [source(fs, path)]);
    const merged = (snaps) => {
        const docs = {};
        snaps.forEach(snap => snap.forEach(d => { docs[d.id] = d.data(); }));
        return docs;
    };
    // One of several queries refused (somebody thought removed who is not)
    // contributes nothing; it must not take the others down with it.
    const refusedAlone = (path, err) => alternatives.has(path) && err?.code === 'permission-denied';
    const NOTHING = { forEach() {} };
    let sdk = null;
    async function api() {
        if (sdk) return sdk;
        const [{ firestore }, fs] = await Promise.all([connect(), import('firebase/firestore')]);
        sdk = { db: firestore, ...fs };
        return sdk;
    }

    return {

        /** Experts sign in here. The one thing about a backend the app is told. */
        signIn: true,

        /** A session before anybody asks who they are: a viewer gets an anonymous one. */
        start() {
            // Loaded here, so no other build loads the sign-in code. Not awaited:
            // who somebody is can arrive after the screen.
            import('../utils/auth')
                .then(({ startAuth }) => startAuth())
                .catch(err => console.warn('Could not start a session; continuing as a reader.', err?.code ?? err));
        },

        // No loadSync, and that is the feature. See the header.

        /**
         * WHO is acting, and WHAT a new author's id should be.
         *
         * An author IS the signed-in person here, so his record is keyed by
         * the Firebase Auth uid and `newAuthorId` is simply that uid. This is
         * what makes the identity question free in firestore.rules: "is this
         * author me" is `authorId == request.auth.uid`, a comparison against
         * the token, with no document to read. The alternative — an opaque
         * author id plus a stored uid to match it against — would put a
         * lookup in front of every ownership check in the file.
         *
         * `taken` is ignored: a uid is already unique, and there is exactly
         * one author per person by construction.
         */
        identity() {
            return identity ? identity() : null;
        },

        // eslint-disable-next-line no-unused-vars
        newAuthorId(taken) {
            return identity ? identity() : null;
        },

        isExpert() {
            return isExpert ? isExpert() : false;
        },

        /** Narrows later reads of a collection, or with no field widens them again. */
        scope(path, field, value) {
            if (field) scopes.set(path, [field, value]);
            else scopes.delete(path);
        },

        /** Reads this collection as several queries; see `alternatives`. */
        queries(path, make) { alternatives.set(path, make); },

        /** Restarts what is listening, after the answer to "which queries" changed. */
        requery(path) { watching.forEach(w => { if (w.path === path) w.start(); }); },

        async load(path) {
            assertCollection(path);
            const fsApi = await api();
            const { getDocs } = fsApi;
            const queries = sources(fsApi, path);
            const answers = await Promise.all(queries.map(q => getDocs(q).catch((err) => {
                if (queries.length > 1 && refusedAlone(path, err)) return null;
                throw err;
            })));
            const snaps = answers.filter(Boolean);
            const docs = merged(snaps);
            if (globalThis.__DB_TRACE) console.log(`[trace] read ${path} x${Object.keys(docs).length}`);
            if (snaps.some(unanswered)) throw notReached();
            return docs;
        },

        /**
         * Stays open, and reports the collection again whenever it changes.
         *
         * This is the difference between reading a board and FOLLOWING one. A
         * viewer who has to reload to see a pick is not watching a draft, and
         * the whole reason the shared store exists is that ten thousand people
         * should see Dan move a player the moment he moves him.
         *
         * Returns an unsubscribe. The first callback arrives with the current
         * contents, which makes it a load as well as a subscription — but the
         * repository still loads first, because a caller awaiting ready() needs
         * an answer even if the connection never opens.
         *
         * @param {string} path
         * @param {(docs: object) => void} onDocs
         * @param {(err: Error) => void} [onError]
         * @returns {() => void}
         */
        watch(path, onDocs, onError) {
            assertCollection(path);
            let stops = [];
            let cancelled = false;
            const halt = () => { stops.forEach(stop => stop()); stops = []; };
            const self = { path, start: async () => {
                try {
                    const fsApi = await api();
                    const { onSnapshot } = fsApi;
                    if (cancelled) return;
                    halt();
                    const queries = sources(fsApi, path);
                    const held = queries.map(() => null);
                    // Metadata changes are asked for so that a collection which
                    // really is empty is heard of once the server confirms it.
                    stops = queries.map((query, i) => onSnapshot(
                        query,
                        { includeMetadataChanges: true },
                        (snap) => {
                            if (!held[i] && unanswered(snap)) return;
                            if (held[i] && snap.docChanges && !snap.docChanges().length) return;
                            held[i] = snap;
                            // Reported once every query has answered.
                            if (held.includes(null)) return;
                            const docs = merged(held);
                            if (globalThis.__DB_TRACE) console.log(`[trace] snapshot ${path} x${Object.keys(docs).length}`);
                            onDocs(docs);
                        },
                        // A listener that dies takes live updates with it and
                        // says nothing. The collection keeps whatever it last
                        // held, which is right — stale beats blank — but
                        // somebody has to be told it stopped being live.
                        (err) => {
                            if (queries.length === 1 || !refusedAlone(path, err)) { onError?.(err); return; }
                            held[i] = NOTHING;
                            if (!held.includes(null)) onDocs(merged(held));
                        },
                    ));
                } catch (err) {
                    onError?.(err);
                }
            } };
            watching.add(self);
            self.start();
            return () => { cancelled = true; watching.delete(self); halt(); };
        },

        async set(path, id, doc) {
            assertCollection(path);
            const { db, doc: docRef, setDoc } = await api();
            // Behind a flag, and only because what this promise DOES during an
            // outage is the whole open question: the docs say it does not
            // resolve until the server acknowledges, and what was observed
            // here looked like it resolved anyway. Left in so the next person
            // can see it rather than infer it.
            if (globalThis.__DB_TRACE) {
                const t0 = Date.now();
                console.log(`[trace] setDoc issued ${path}/${id}`);
                try {
                    await setDoc(docRef(db, path, id), doc);
                    console.log(`[trace] setDoc RESOLVED ${path}/${id} after ${Date.now() - t0}ms`);
                } catch (e) {
                    console.log(`[trace] setDoc REJECTED ${path}/${id} after ${Date.now() - t0}ms: ${e?.code ?? e?.message}`);
                    throw e;
                }
                return;
            }
            await setDoc(docRef(db, path, id), doc);
        },

        async remove(path, id) {
            assertCollection(path);
            const { db, doc: docRef, deleteDoc } = await api();
            await deleteDoc(docRef(db, path, id));
        },

        /**
         * A batch per 500 changes. `doc: null` is a deletion — the distinction
         * the whole commit path depends on, and not the same as a document
         * whose fields happen to be empty.
         */
        async commit(path, changes) {
            if (globalThis.__DB_TRACE) {
                const t0 = Date.now();
                const n = changes?.length ?? 0;
                console.log(`[trace] batch issued ${path} x${n}`);
                try {
                    const out = await this.commitInner(path, changes);
                    console.log(`[trace] batch RESOLVED ${path} x${n} after ${Date.now() - t0}ms`);
                    return out;
                } catch (e) {
                    console.log(`[trace] batch REJECTED ${path} x${n} after ${Date.now() - t0}ms: ${e?.code ?? e?.message}`);
                    throw e;
                }
            }
            return this.commitInner(path, changes);
        },

        async commitInner(path, changes) {
            assertCollection(path);
            if (!changes?.length) return;
            const { db, doc: docRef, writeBatch } = await api();

            for (const group of chunk(changes)) {
                const batch = writeBatch(db);
                group.forEach(({ id, doc, merge }) => {
                    const ref = docRef(db, path, id);
                    if (doc === null) batch.delete(ref);
                    else if (merge) batch.set(ref, doc, { merge: true });
                    else batch.set(ref, doc);
                });
                await batch.commit();
            }
        },

        /**
         * Like commit(), but items span DIFFERENT collections and still land
         * in one writeBatch() together — Firestore's batch was never limited
         * to one collection, only this file's own commit(path, changes) shape
         * was. Needed wherever two documents in different collections must
         * land together or not at all (claiming a board also claims its
         * author record, and two independent commits can interleave and split
         * ownership between them — see boardRegistry.js claimBoard()).
         * Chunked the same way and for the same reason as commit(): a group
         * over 500 stops being one atomic write regardless of which
         * collections it touches, which is a Firestore limit, not a choice.
         */
        async commitMany(items) {
            if (!items?.length) return;
            items.forEach(({ path }) => assertCollection(path));
            const { db, doc: docRef, writeBatch } = await api();

            for (const group of chunk(items)) {
                const batch = writeBatch(db);
                group.forEach(({ path, id, doc, merge }) => {
                    const ref = docRef(db, path, id);
                    if (doc === null) batch.delete(ref);
                    // A PATCH changes the fields named and leaves the rest of
                    // the document alone. A set replaces it — and the caller
                    // that wants one field changed has to reassemble the whole
                    // record from its cache to do that, which writes every
                    // stale field it is holding back over whatever the store
                    // has. For the board document that stale field is
                    // OWNERSHIP, the rules refuse the write, and the refusal
                    // takes the 328 entries batched with it.
                    else if (merge) batch.set(ref, doc, { merge: true });
                    else batch.set(ref, doc);
                });
                await batch.commit();
            }
        },

        /**
         * Now or not at all: a transaction is never held back to be sent later,
         * as a batch is. `ifAbsent`: written only where there is no such
         * document. Answers what was written.
         */
        async commitNow(items) {
            items.forEach(({ path }) => assertCollection(path));
            const { db, doc: docRef, runTransaction, getDocFromServer } = await api();
            const ref = ({ path, id }) => docRef(db, path, id);
            let written = [];
            let sent = false;
            try {
                // Run again by the SDK where it fails: once sent, it stays possibly done.
                await runTransaction(db, async (tx) => {
                    // Every one is read, so that without a connection it fails before anything is sent.
                    const there = await Promise.all(items.map(item => tx.get(ref(item))));
                    written = items.filter((item, i) => !(item.ifAbsent && there[i].exists()));
                    written.forEach((item) => {
                        if (item.doc === null) tx.delete(ref(item));
                        else if (item.merge) tx.set(ref(item), item.doc, { merge: true });
                        else tx.set(ref(item), item.doc);
                    });
                    sent = true;
                });
            } catch (err) {
                if (!sent || !UNCLEAR.has(err?.code)) throw err;
                // Lost on the way there or on the way back: ask what is there.
                const found = await Promise.all(written.map(item => getDocFromServer(ref(item))))
                    .catch(() => { throw Object.assign(err, { unanswered: true }); });
                if (!written.every((item, i) => holds(found[i], item))) throw err;
            }
            return written;
        },

        /**
         * Firestore has no "delete this collection" — that is a server-side
         * operation, because a collection does not exist apart from its
         * documents. So it is a read and then a batched delete, which is what
         * the console does too.
         */
        async clear(path) {
            assertCollection(path);
            const { db, collection, getDocs } = await api();
            const snap = await getDocs(collection(db, path));
            const ids = [];
            snap.forEach(d => ids.push(d.id));
            await this.commit(path, ids.map(id => ({ id, doc: null })));
        },
    };
}
