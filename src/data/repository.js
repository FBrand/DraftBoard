/**
 * One way in and out of stored data, so the store underneath can change
 * without the app noticing.
 *
 * The interface is Firestore's, narrowed to what this app does: documents in
 * named collections, addressed by id. Swapping localStorage for Firestore
 * should be a change of adapter.
 *
 * ## Reads are synchronous, writes are not
 *
 * This is the part that matters, and it is not a compromise — it is how a
 * client with a live document store actually behaves. You subscribe to a
 * collection once, keep a local copy, and render from that copy; you do not
 * await a read to draw a frame. So the repository loads a collection
 * asynchronously and then serves reads from memory, synchronously.
 *
 * That keeps components able to render in one pass — a board ranks 328 players
 * on every keystroke and cannot await anything — while writes go through the
 * adapter and may take as long as a network does. Writes update memory first
 * and notify subscribers, so the UI moves at once and the store catches up.
 *
 * So a write is on screen before it has landed. One that does not reach the
 * store is queued and retried; one the store refuses is taken off the screen
 * and kept apart. See flush() and failed().
 */
// Both read storage when first loaded, so the prefix has to be in place before
// them, however the bundler splits the chunks.
import './storagePrefix';
import { device as browser } from './device';
import { createAdapter } from './backend';
import { classifyWriteError } from './writeErrors';
import { createSavedQueue, keyOf, queueRecordId } from './savedQueue';

export { queueRecordId };

/**
 * @param {import('./types').Adapter} adapter
 */
export function createRepository(adapter, { device = browser } = {}) {
    const cache = new Map();       // collection -> { [id]: doc }
    const loading = new Map();     // collection -> Promise
    const listeners = new Map();   // collection -> Set<fn>

    const notify = (collection) => {
        listeners.get(collection)?.forEach(fn => {
            try { fn(cache.get(collection)); } catch { /* a listener must not break a write */ }
        });
    };

    /**
     * What the STORE said, kept apart from what this browser believes.
     *
     * The cache is not the store's answer and never was: ready(),
     * startWatching() and ensureLoaded() all merge the queue into it before
     * storing it, destructively, so afterwards there is no way back. Every
     * failure this month is a caller that needed the difference — seeding asks
     * "are there boards?" to decide whether a project still needs one, and its
     * own refused writes answered yes, for weeks.
     */
    const fromStore = new Map();

    /**
     * Writes the store has JUDGED and rejected. Merged into nothing.
     *
     * The third outcome the old model had no room for. It had two states —
     * saved, and not saved yet — for a world with three, and the missing one
     * is the write that will never land. Left in `pending` it was laid over
     * every read by withPending below, so a rejected change was shown as
     * stored, indefinitely, across reloads.
     *
     * Not discarded either: dropping it makes the screen revert with no
     * explanation, which this project removed on purpose once already. Held,
     * never read, surfaced as refused — see refusedWrites() — so it can be
     * retried or abandoned deliberately.
     */
    const refused = new Map();

    /**
     * Whatever the store returned, with anything still queued laid on top.
     * A pending write is by definition newer than the store's answer.
     */
    function withPending(collection, docs, { recordsOnly = false } = {}) {
        const merged = { ...(docs ?? {}) };
        const lay = (w) => {
            if (w.collection !== collection) return;
            if (w.doc === null) delete merged[w.id];
            else if (!w.merge) merged[w.id] = w.doc;
            else if (merged[w.id] || !recordsOnly) merged[w.id] = { ...(merged[w.id] ?? {}), ...w.doc };
        };
        sending.forEach(lay);   // sent, not acknowledged
        pending.forEach(lay);   // refused, waiting to be retried
        return merged;
    }

    /**
     * Collections the STORE has answered for.
     *
     * Deliberately not `cache.has()`. A write primes the cache for a collection
     * that may never have loaded — `applyLocal` and `commit` both have to, so
     * the change shows at once — and `ready()` reading `cache.has()` took that
     * one document as the whole collection and skipped the store for good.
     *
     * Against a local adapter that is invisible: the write went to the same
     * place the read would have come from. Against a remote one a viewer opened
     * the app, something wrote a single document before the season had arrived,
     * and `openBoards()` awaited a `ready()` that resolved instantly on an
     * empty collection — so it concluded nobody had ever made a board and
     * seeded a private season over the top of the expert's. 6 boots out of 6.
     *
     * `restoreQueue` documents the same trap and guards it by hand; this is
     * that guard made general.
     */
    const loaded = new Set();
    // When what is held was last heard from the store.
    const heard = new Map();
    // Collections being loaded BY their watcher (see readyVia). The snapshot
    // guard below has to let their first snapshot through: it is the load,
    // not a late arrival after an invalidate.
    const loadingByWatch = new Set();
    // Loads the store could not answer.
    const unread = new Set();

    /**
     * Collections being kept up to date by the store, and how to stop.
     *
     * Only a store that can push has any — localStorage cannot change behind
     * the app's back, so nothing is listened to and no watcher is started.
     */
    const watchers = new Map();

    /** How many callers are following each collection. */
    const followers = new Map();

    /**
     * Writes sent to the store and not yet acknowledged.
     *
     * `pending` holds writes that FAILED and are waiting to be retried. That
     * was the whole story while the store only ever answered when asked: a
     * write in flight needed no protection, because nothing could overwrite
     * the cache underneath it.
     *
     * A store that pushes changes it. A snapshot can arrive in the gap
     * between showing somebody's drag and the server accepting it, carrying
     * the position the player was in before — so he would jump back across
     * the board, and then jump forward again a moment later when the write
     * landed. On a live broadcast that reads as the app losing the pick.
     */
    const sending = new Map();

    /**
     * A newer write to a document takes over from an older one still waiting.
     * Left queued, the retry would send the old value over the new one. A patch
     * is laid onto the waiting write, so its other fields still go out.
     */
    function supersede(collection, id, doc, merge) {
        const key = keyOf(collection, id);
        const seq = number(key, doc, merge);
        [pending, refused].forEach((queue) => {
            const held = queue.get(key);
            if (!held) return;
            if (merge && doc && held.doc) queue.set(key, { ...held, doc: { ...held.doc, ...doc } });
            else queue.delete(key);
        });
        return seq;
    }

    // Per document: how many writes have been issued, and which of them last
    // replaced it or set each field. Answers can arrive in any order.
    const latest = new Map();

    function number(key, doc, merge) {
        const held = latest.get(key) ?? { seq: 0, whole: 0, fields: new Map() };
        held.seq += 1;
        if (!merge || doc === null) {
            held.whole = held.seq;
            held.fields.clear();
        } else Object.keys(doc).forEach(f => held.fields.set(f, held.seq));
        latest.set(key, held);
        return held.seq;
    }

    /**
     * What of a failed write nothing newer has overtaken, or null. Sending the
     * rest again would put an old value over a new one. A full write trimmed
     * to a patch can no longer remove a field; nothing here relies on that.
     */
    function stillCurrent(write) {
        const held = latest.get(keyOf(write.collection, write.id));
        const seq = write.seq ?? 0;
        if (!held || held.seq <= seq) return write;
        if (held.whole > seq || write.doc === null) return null;
        const untouched = Object.entries(write.doc).filter(([f]) => !((held.fields.get(f) ?? 0) > seq));
        return untouched.length ? { ...write, doc: Object.fromEntries(untouched), merge: true } : null;
    }

    // Somebody else's queued writes, kept for when they are back: never shown, counted
    // or sent. `pending` and `refused` hold only this person's.
    const elsewhere = new Map();
    const others = w => !!w.by && w.by !== identity();
    const storedKey = (w, isRefused) => keyOf(w.collection, queueRecordId({ id: w.id, refused: isRefused }));
    // Writes that are the app's own doing, which it repeats by itself: by key. Nobody made
    // them, so they are not kept for after a reload, said on the bar, asked about or filed.
    const appsOwn = new Set();
    const theirs = key => !appsOwn.has(key);

    const asRefused = w => ({
        collection: w.collection, id: w.id, doc: w.doc, op: w.op, merge: w.merge, attempts: 0, refused: true, by: w.by,
    });

    /** Files every queued write under whose it is. Returns the collections it touched. */
    function sortByWho() {
        const touched = new Set();
        pending.forEach((w, key) => {
            if (!others(w)) return;
            elsewhere.set(key, w);
            pending.delete(key);
            touched.add(w.collection);
        });
        refused.forEach((w, key) => {
            if (!others(w)) return;
            elsewhere.set(storedKey(w, true), asRefused(w));
            refused.delete(key);
            touched.add(w.collection);
        });
        elsewhere.forEach((w, at) => {
            if (others(w)) return;
            elsewhere.delete(at);
            const { refused: wasRefused, ...own } = w;
            const queue = wasRefused ? refused : pending;
            const key = keyOf(w.collection, w.id);
            // A newer write of mine to the same document stays.
            if (!queue.has(key)) queue.set(key, wasRefused ? own : { ...own, attempts: 0 });
            touched.add(w.collection);
        });
        return touched;
    }

    /** After a sign-in or a sign-out: the screen and the save bar are whoever is here now's. */
    function whoChanged() {
        const touched = sortByWho();
        if (!touched.size) return;
        gaveUp = false;
        lastError = null;
        lastAdvice = null;
        touched.forEach((collection) => {
            if (!cache.has(collection)) return;
            cache.set(collection, withPending(collection, fromStore.get(collection) ?? cache.get(collection)));
            notify(collection);
        });
        scheduleRetry();
        announce();
    }

    function startSending(collection, id, doc, op, merge, app = false) {
        if (id == null) return Object.assign(() => {}, { seq: 0 });
        sortByWho();
        const by = identity();
        const key = keyOf(collection, id);
        // Somebody else's waiting write of this document gives way: merged, it would
        // go out with this person's rights.
        elsewhere.delete(key);
        elsewhere.delete(storedKey({ collection, id }, true));
        // A person's change of the same document stays theirs.
        if (app && !sending.has(key) && !pending.has(key) && !refused.has(key)) appsOwn.add(key);
        else if (!app) appsOwn.delete(key);
        const seq = supersede(collection, id, doc, merge);
        // A patch adds to one still unanswered, or the saved queue would hold
        // only the newer one's fields.
        const held = sending.get(key);
        let write = { collection, id, doc, op, merge, seq, by };
        if (merge && doc && held?.doc && held.by === by) write = { ...write, doc: { ...held.doc, ...doc }, merge: held.merge };
        sending.set(key, write);
        if (!since.has(key)) since.set(key, Date.now());
        watchLate();
        const done = () => {
            if (sending.get(key) !== write) return;
            sending.delete(key);
            since.delete(key);
        };
        done.seq = seq;
        done.by = by;
        return done;
    }

    /** An empty screen must not pass for an empty database. */
    function reportReadFailure(collection) {
        const error = adapter.readError?.(collection);
        // Refused is an answer: a viewer is not let into everything.
        if (!error || classifyWriteError(error).reason === 'permission-denied') return false;
        // Said once: the collection counts as unread until it has been read.
        if (!unread.has(collection)) {
            reportWriteError({
                collection, id: null, op: 'read', error, permanent: false,
                advice: 'Could not load from the database, so what is on screen may be incomplete. Reload when online.',
            });
        }
        return true;
    }

    /**
     * Loads a collection into memory once. Returns a promise for the caller.
     *
     * @param {object} [opts]
     * @param {boolean} [opts.quiet]  a failure is the caller's to report: it does
     *   not count as something missing from the page
     */
    function ready(collection, { quiet = false } = {}) {
        if (loaded.has(collection)) return Promise.resolve(cache.get(collection));
        if (loading.has(collection)) return loading.get(collection);

        const promise = adapter.load(collection).catch((error) => {
            // Forgotten, so the next caller tries again.
            loading.delete(collection);
            throw error;
        }).then(docs => {
            // A read the store could not answer must not count as loaded, or a
            // transient failure would be cached for the life of the page and
            // never retried.
            if (!adapter.readFailed?.(collection)) { loaded.add(collection); unread.delete(collection); heard.set(collection, Date.now()); }
            else if (!quiet && reportReadFailure(collection)) unread.add(collection);
            else unread.delete(collection);   // refused: nothing is missing
            announce();
            // Anything still queued is NEWER than anything the store can
            // return — that is what "not saved yet" means — so it goes on top.
            // Refusals do not: see `refused`.
            fromStore.set(collection, docs);
            cache.set(collection, withPending(collection, docs));
            loading.delete(collection);
            notify(collection);
            return cache.get(collection);
        });
        loading.set(collection, promise);
        return promise;
    }

    /**
     * Loads a collection by WATCHING it, rather than reading it and then
     * watching it as well.
     *
     * ready() + follow() on the same collection is two queries, and Firestore
     * bills both: a get charges per document, and a listener "charges the
     * initial result set once, then one read per changed document". The
     * player registry is 728 documents and the draft follows it, so every
     * page load was paying about 1,456 reads for one collection — on a free
     * tier of 50,000 a day, that alone is most of a load.
     *
     * The first snapshot carries exactly what the load would have returned,
     * so the load is redundant. What it is NOT is guaranteed to arrive: the
     * existing comment on follow() is right that a first snapshot that never
     * comes would hang the app rather than show it a stale board. So this
     * keeps that promise by racing — whichever answers first settles it, and
     * a watch that stays silent falls back to the ordinary read instead of
     * leaving a caller awaiting forever.
     *
     * Returns the same shape ready() does, and is a no-op difference for any
     * adapter with no watch: local and memory fall straight through.
     */
    function readyVia(collection, { timeoutMs = 4000 } = {}) {
        if (loaded.has(collection)) return Promise.resolve(cache.get(collection));
        if (loading.has(collection)) return loading.get(collection);
        if (!adapter.watch) return ready(collection);

        let settle;
        const promise = new Promise((resolve) => { settle = resolve; });
        loading.set(collection, promise);

        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            loading.delete(collection);
            settle(cache.get(collection));
        };

        // The fallback. Not an error path — a watch can be slow for ordinary
        // reasons — so it reads the collection the old way and lets the
        // watcher keep running underneath for whenever it does arrive.
        const timer = setTimeout(() => {
            if (done) return;
            loadingByWatch.delete(collection);
            loading.delete(collection);
            ready(collection).then(finish, finish);
        }, timeoutMs);

        // subscribe() fires on every notify, and startWatching's callback
        // notifies once the first snapshot lands — which is the moment the
        // collection is loaded.
        const stop = subscribe(collection, () => { stop(); finish(); });
        followers.set(collection, (followers.get(collection) ?? 0) + 1);
        loadingByWatch.add(collection);
        startWatching(collection);

        return promise;
    }

    /**
     * Follows a collection: subscribes to it AND keeps it up to date from the
     * store, for as long as somebody is listening.
     *
     * Opt-in, per collection, and counted — because a listener is not free.
     * Every collection the app touches was watched at first, which is twenty
     * open streams per viewer: on a real project that is twenty times the
     * reads, and against the emulator it was enough to fill the log with
     * NETWORK_ERROR and leave the client wedged offline, where writes queue
     * for ever and nothing says why. A board is worth following. The season
     * record and the player registry are read once and change almost never.
     *
     * @returns {() => void} stop listening; the last one out stops the watch
     */
    function follow(collection, fn) {
        const unsubscribe = subscribe(collection, fn);
        followers.set(collection, (followers.get(collection) ?? 0) + 1);
        startWatching(collection);
        let done = false;
        return () => {
            if (done) return;
            done = true;
            unsubscribe();
            const left = (followers.get(collection) ?? 1) - 1;
            if (left > 0) { followers.set(collection, left); return; }
            followers.delete(collection);
            stopWatching(collection);
        };
    }

    /**
     * Keeps a collection up to date once it has loaded.
     *
     * The load still happens first and is still what ready() resolves on: a
     * caller awaiting it needs an answer even if the connection never opens,
     * and a first snapshot that never arrives would hang the app rather than
     * show it a stale board. This is the difference between reading the shared
     * record and following it — an expert moves a player and the people
     * watching see it, without being told to reload.
     *
     * A pending write still wins, same as on load. Somebody who has just
     * dragged a player must not watch him jump back because the store answered
     * a moment later with the version it held before.
     */
    function startWatching(collection) {
        if (!adapter.watch || watchers.has(collection)) return;
        const stop = adapter.watch(
            collection,
            (docs) => {
                // Dropped rather than applied if the collection has since been
                // invalidated — a late snapshot would otherwise resurrect what
                // a wipe has just removed. A collection loading THROUGH its
                // watcher is the one exception: its first snapshot is the
                // load itself, and dropping it would hang the caller waiting
                // on it (readyVia).
                // So is one whose load failed: the listener is how it recovers.
                if (!loaded.has(collection)) {
                    if (!loadingByWatch.has(collection) && !unread.has(collection)) return;
                    if (unread.delete(collection)) announce();
                    loadingByWatch.delete(collection);
                    if (!adapter.readFailed?.(collection)) loaded.add(collection);
                }
                fromStore.set(collection, docs);
                heard.set(collection, Date.now());
                cache.set(collection, withPending(collection, docs));
                notify(collection);
            },
            (err) => {
                // Refused is an answer, not an outage: somebody was never to see
                // this, or no longer is. What is on screen stays; dropping it
                // would empty a person's own board whose access is only being
                // confirmed, and nothing would start the listener again. What
                // has to disappear leaves through the list it was in.
                if (classifyWriteError(err).reason === 'permission-denied') return;
                // Never read: that is what is wrong, and one message says it.
                if (!loaded.has(collection)) {
                    if (reportReadFailure(collection)) unread.add(collection);
                    announce();
                    return;
                }
                reportWriteError({
                    collection,
                    id: null,
                    op: 'watch',
                    error: err,
                    permanent: false,
                    advice: 'Live updates stopped. What is on screen is the last the store sent. Reload to catch up.',
                });
            },
        );
        watchers.set(collection, stop);
    }

    function stopWatching(collection) {
        if (collection == null) {
            watchers.forEach(stop => { try { stop(); } catch { /* already gone */ } });
            watchers.clear();
            return;
        }
        const stop = watchers.get(collection);
        if (stop) { try { stop(); } catch { /* already gone */ } }
        watchers.delete(collection);
    }

    /** What a synchronous read answers: nothing until the collection is there. */
    function ensureLoaded(collection) {
        return cache.get(collection) ?? null;
    }

    /**
     * What the store returned, with nothing of this browser's over it.
     *
     * For callers that DECIDE rather than render. "Does the database have
     * boards?" is not "does my screen show boards", and conflating them let
     * one refused write convince the app it had seeded a project it had never
     * written a document to. Null when the store has not answered — a third
     * answer again, and callers that decide must treat it as one.
     */
    function storedDocs(collection) {
        return fromStore.get(collection) ?? null;
    }

    /** Work the store rejected: kept, read by nothing, shown as refused. */
    function refusedWrites() {
        return [...refused.values()];
    }

    /** Abandons rejected work, deliberately. */
    function discardRefused() {
        const n = refused.size;
        const touched = new Set([...refused.values()].map(w => w.collection));
        refused.clear();
        // Nothing rejected and nothing queued is "saved", and it has to say
        // so — leaving the indicator on "could not save" after the only
        // thing it was about has been discarded is the same lie in reverse.
        if (!pending.size) { gaveUp = false; lastError = null; lastAdvice = null; }
        // Off disk as well, or the next visit picks it straight back up —
        // refusals are written down so a reload does not silently drop them,
        // which means discarding has to take them out of both places.
        saved.save();
        touched.forEach(notify);
        announce();
        return n;
    }

    /** Synchronous read. Null until the collection has loaded. */
    function docs(collection) {
        return ensureLoaded(collection);
    }

    /**
     * For a screen that may draw before the load: never null, and this person's
     * own documents are in it from the start. A write alone does not make a
     * collection read, so until the load it lies over what is already known.
     */
    function view(collection) {
        if (loaded.has(collection)) return cache.get(collection) ?? {};
        const known = adapter.peek?.(collection) ?? {};
        return withPending(collection, { ...known, ...(cache.get(collection) ?? {}) });
    }

    /**
     * As `docs`, without what this person keeps over the store: what is published, their unsent edits
     * included. `known`: records the caller holds, for the edits to lie on. Where the collection is not
     * read whole, a change of some fields with no record under it is left out.
     */
    function published(collection, known = {}) {
        const store = adapter.published?.(collection) ?? (loaded.has(collection) ? cache.get(collection) : {});
        const recordsOnly = !loaded.has(collection) || scoped.has(collection);
        return withPending(collection, { ...known, ...store }, { recordsOnly });
    }

    /** When the store last said what is held: now while it is followed. */
    function readAt(collection) {
        return watchers.has(collection) ? Date.now() : heard.get(collection);
    }

    /**
     * Every collection the cache is holding, by path.
     *
     * For a caller that has to walk what is there rather than ask about a
     * name it already knows — the Firestore seeder, which runs the app
     * against an in-memory store and then uploads whatever came out. Listing
     * the paths by hand there meant a collection added to the app was
     * silently left out of the upload.
     */
    function collections() {
        return [...cache.keys()];
    }

    /**
     * Whether this collection can be read synchronously yet. "Nothing here" and
     * "not loaded yet" are different answers, and the add form would let somebody
     * add a duplicate of a player it simply had not seen yet.
     */
    function isLoaded(collection) {
        return cache.has(collection);
    }

    /** Whether the store has answered. A write made before that fills the cache too. */
    function hasRead(collection) {
        return loaded.has(collection);
    }

    /** Whether anybody can sign in to this store. */
    function canSignIn() {
        return !!adapter.signIn;
    }

    /**
     * Whether the store pushes changes, or only answers when asked.
     *
     * A view uses this to decide whether following is worth the subscription:
     * against localStorage nothing can change behind the app's back, so
     * re-reading on every notify would be work with no possible new answer.
     */
    function isLive() {
        return !!adapter.watch;
    }

    /** Reads a collection from the store again. `opts` as for ready(). */
    async function reread(collection, opts) {
        await loading.get(collection);
        adapter.reread?.(collection);
        loaded.delete(collection);
        await ready(collection, opts);
    }

    /**
     * Whether the last load of this collection failed to reach the store.
     *
     * For callers that must not mistake "could not read" for "nothing there".
     * Always false against a store that cannot fail to be reached.
     */
    function loadFailed(collection) {
        return adapter.readFailed?.(collection) ?? false;
    }

    /**
     * Who is acting and whether this person's writes will be accepted — both
     * forwarded from the adapter, because both are things only the backend knows.
     *
     * They live here so that a store can ask without importing auth.js. On a
     * local build there is no auth.js to import at all, and on a Firebase one
     * importing it from `boardRegistry` would close a real cycle
     * (boardRegistry -> auth -> permissions -> boardRegistry). The adapter
     * was handed the answers when `backend.js` built it; everything above
     * asks the same way regardless of which backend is underneath.
     */
    function identity() {
        return adapter.identity?.() ?? null;
    }

    function isExpert() {
        return adapter.isExpert?.() ?? false;
    }

    function get(collection, id) {
        return ensureLoaded(collection)?.[id] ?? null;
    }

    function all(collection) {
        return Object.values(ensureLoaded(collection) ?? {});
    }

    function applyLocal(collection, id, doc) {
        const current = cache.get(collection) ?? {};
        const next = { ...current };
        if (doc === null) delete next[id];
        else next[id] = doc;
        cache.set(collection, next);
        notify(collection);
    }

    // ── Writes that can fail, and are not thrown away ─────────────────────
    //
    // A write updates memory first, notifies, and reaches the store after —
    // right for a UI that must not wait, and a lie if the store then refuses.
    //
    // The first version of this put the local change BACK when a write failed.
    // That is honest about storage and terrible for the person: the work is
    // gone, and the only notice is a message saying so. Against localStorage
    // it barely mattered — a full quota is the only way to fail. Over a
    // network, offline is Tuesday.
    //
    // So a refused write is KEPT. The change stays in memory and on screen,
    // goes into a queue, and is retried with a widening gap. What is on screen
    // is the truth about what you did; the sync state is the truth about
    // whether anybody else can see it yet, and those are two different facts
    // that deserve two different places to live.
    //
    // Only when the queue gives up does the app admit defeat — and then it
    // says so loudly and offers the work as a file, because a session export
    // is the one escape hatch that does not need the backend to be working.
    const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];
    const PATIENT_MS = 60_000;

    const pending = new Map();      // key -> { collection, id, doc, op, attempts }

    // Refused AND unacknowledged. A write the store never answered is not
    // safe just because nothing threw: offline, the Firestore SDK neither
    // resolves nor rejects it, it buffers in memory — and initializeFirestore
    // is called without a local cache, so that buffer dies with the tab too.
    // "Seems stuck" IS the unacknowledged state, which makes it the one most
    // likely to be in flight when somebody reloads.
    //
    // `sending` goes in last: if a key is in both, the copy being sent is the
    // newer one.
    function unlanded() {
        const byKey = new Map();
        pending.forEach((w, k) => byKey.set(k, w));
        sending.forEach((w, k) => {
            // The one just refused is still here until its send has ended.
            if ((refused.get(k)?.seq ?? -1) >= (w.seq ?? 0)) return;
            byKey.set(k, { ...w, attempts: 0 });
        });
        // Refusals are written down too, flagged, so a reload does not quietly
        // discard work the store rejected. Losing it on refresh is the same
        // silent revert that dropping it from reads would have been.
        // Each under its own record: a newer write of the same document may still be
        // unanswered, and neither must take the other's place.
        refused.forEach(w => byKey.set(storedKey(w, true), asRefused(w)));
        byKey.forEach((w, at) => { if (!theirs(keyOf(w.collection, w.id))) byKey.delete(at); });
        elsewhere.forEach((w, at) => { if (!byKey.has(at)) byKey.set(at, w); });
        return [...byKey.values()];
    }

    const saved = createSavedQueue({ device, writes: unlanded });

    function restoreQueue() {
        saved.read().forEach(({ id, write: w }) => {
            const key = keyOf(w.collection, w.id);
            // Nobody is known yet at a page's start: whoChanged files these again.
            if (others(w)) elsewhere.set(keyOf(w.collection, id), w);
            else if (w.refused) refused.set(key, { ...w });
            else pending.set(key, { ...w, attempts: 0 });
        });

        // Deliberately NOT applied to the cache here. Putting them in would
        // make `cache.has(collection)` true, and `ready()` takes that as "this
        // collection is loaded" and skips the store entirely — a restored
        // queue of two rows became the whole depth chart, and a reload with an
        // unsaved change dropped 84 of 91 players. They are merged on top when
        // the collection actually loads; see `ready`.
        if (!pending.size && !refused.size) return;
        scheduleRetry();
        announce();
    }
    const syncListeners = new Set();
    const writeErrorListeners = new Set();
    let retryTimer = null;
    let lastError = null;
    let lastAdvice = null;
    let gaveUp = false;
    let inFlight = 0;

    // Set while the browser cannot keep this person's changes.
    let unkept = false;
    const UNSAVED = 'This browser\'s storage is full or blocked, so your changes are not being kept. Free some space, then try again.';
    // No button reloads for them: what was changed on this page would go with it.
    const UNREAD_HERE = 'This browser\'s storage could not be read, so your saved work is not shown. What you change now is not kept: reloading the page, which tries the storage again, loses it.';
    device.onProblem((error) => {
        unkept = !!error;
        announce();
    });

    // A write made without a connection neither lands nor fails: time is the only sign there is.
    const LATE_MS = 55_000;
    // Beside the writes, not in them: a write is stored as it is, and compared between tabs.
    const since = new Map();   // key -> when this document went on its way
    const late = at => Date.now() - at >= LATE_MS;
    let lateTimer = null;
    /** One timer, for the oldest still on the way that is not late yet. */
    function watchLate() {
        if (lateTimer) return;
        const oldest = Math.min(...[...since.values()].filter(at => !late(at)));
        if (!Number.isFinite(oldest)) return;
        lateTimer = setTimeout(() => { lateTimer = null; announce(); watchLate(); }, oldest + LATE_MS - Date.now());
    }
    globalThis.addEventListener?.('online', () => announce());
    globalThis.addEventListener?.('offline', () => announce());

    /** This person's writes the database does not hold, waiting or refused: for a backup file. */
    function unsent() {
        return unlanded().filter(w => !others(w)).map(({ collection, id, doc, op, merge, refused: no }) => ({
            collection, id, doc, op, ...(merge ? { merge } : {}), ...(no ? { refused: true } : {}),
        }));
    }

    /** What the UI shows: are we saved, saving, behind, or beaten. */
    function syncState() {
        if (unkept) {
            const advice = device.readable() ? UNSAVED : UNREAD_HERE;
            return { state: 'failed', unsaved: true, unread: !device.readable(), pending: pending.size, refused: 0, error: null, advice };
        }
        const count = map => [...map.keys()].filter(theirs).length;
        const waits = count(pending), onWay = count(sending), no = count(refused);
        if (no) {
            return {
                state: 'failed', pending: waits, refused: no,
                error: lastError, advice: lastAdvice,
            };
        }
        if (gaveUp && waits) return { state: 'failed', pending: waits, refused: 0, error: lastError, advice: lastAdvice };
        // Where there is no database, none of what follows is about one.
        const database = canSignIn();
        const offline = database && globalThis.navigator?.onLine === false;
        if (waits) {
            return {
                state: 'retrying', pending: new Set([...pending.keys(), ...sending.keys()].filter(theirs)).size, refused: 0, error: lastError, advice: lastAdvice,
                database, quota: [...pending].every(([key, w]) => !theirs(key) || w.patient),
            };
        }
        if (database && onWay && (offline || [...since].some(([key, at]) => theirs(key) && late(at)))) {
            return { state: 'waiting', pending: onWay, refused: 0, error: null, advice: null };
        }
        if (offline) return { state: 'offline', pending: 0, refused: 0, error: null, advice: null };
        if (inFlight && onWay) return { state: 'saving', pending: 0, sending: onWay, refused: 0, error: null, advice: null };
        return { state: 'saved', pending: 0, refused: 0, error: null, advice: null };
    }

    /** Whether something the app asked for has still not been read. */
    function hasUnread() {
        return unread.size > 0;
    }

    /** Not read, and not because the rules keep it from this person. */
    function notRead(collection) {
        return loadFailed(collection) && adapter.readError?.(collection)?.code !== 'permission-denied';
    }

    /** Reads again what could not be read, and tells whoever listens. True once nothing is missing. */
    async function rereadUnread() {
        await Promise.all([...unread].map(collection => reread(collection).then(() => notify(collection), () => {})));
        return !unread.size;
    }

    /** Whether a write to this document is still waiting to be sent again. */
    function isQueued(collection, id) {
        return pending.has(keyOf(collection, id));
    }

    const isSending = paths => [...sending.values()].some(w => paths.includes(w.collection));

    /** Whether nothing written to these collections is on its way, waiting or refused. */
    function isLanded(paths) {
        return [sending, pending, refused].every(queue => ![...queue.values()].some(w => paths.includes(w.collection)));
    }

    function announce() {
        const snapshot = syncState();
        syncListeners.forEach(fn => {
            try { fn(snapshot); } catch { /* a listener must not break a write */ }
        });
    }

    /** Called whenever the sync state changes. Returns an unsubscribe. */
    function onSyncChange(fn) {
        syncListeners.add(fn);
        try { fn(syncState()); } catch { /* ignore */ }
        return () => syncListeners.delete(fn);
    }

    /** Notified when a write did not reach the store. Returns an unsubscribe. */
    function onWriteError(fn) {
        writeErrorListeners.add(fn);
        return () => writeErrorListeners.delete(fn);
    }

    function reportWriteError(detail) {
        writeErrorListeners.forEach(fn => {
            try { fn(detail); } catch { /* a listener must not break the queue */ }
        });
    }

    /**
     * Parks a write to try again.
     *
     * Keyed by document, so a player dragged five times while offline is one
     * pending write holding the latest position rather than five holding a
     * history nobody asked for. The attempt count follows the DOCUMENT, so a
     * document that keeps failing still runs out of patience.
     */
    function enqueue({ collection, id, doc, op, merge, by, seq = 0 }) {
        const key = keyOf(collection, id);
        const held = pending.get(key);
        const attempts = held?.attempts ?? 0;
        // In the order startSending writes them: what is saved is compared as text, and must not differ by that alone.
        let next = { collection, id, doc, op, merge, seq, by, attempts };
        if (held && (held.seq ?? 0) > seq) {
            // The one arriving is older: it goes underneath.
            next = held.merge && held.doc && doc
                ? { ...held, doc: { ...doc, ...held.doc }, merge }
                : held;
        } else if (merge && held?.doc) {
            // A patch on top of a parked write adds to it rather than replacing it.
            next = { ...next, doc: { ...held.doc, ...doc }, merge: held.merge };
        }
        pending.set(key, next);
        saved.save();
        scheduleRetry();
        announce();
    }

    function scheduleRetry() {
        if (retryTimer || !pending.size || gaveUp) return;
        const worst = Math.min(...[...pending.values()].map(w => w.attempts));
        const patient = [...pending.values()].every(w => w.patient);
        const wait = patient ? PATIENT_MS : BACKOFF_MS[Math.min(worst, BACKOFF_MS.length - 1)];
        retryTimer = setTimeout(() => { retryTimer = null; flush(); }, wait);
    }

    /**
     * Takes refused fields out of a newer patch that was carrying them along,
     * which leaves a patch again. A newer whole document carried nothing.
     */
    function withdraw(key, seq = 0, doc = {}) {
        const later = sending.get(key);
        if (!later?.doc || !(later.seq > seq) || latest.get(key)?.whole > seq) return;
        later.doc = Object.fromEntries(Object.entries(later.doc).filter(([f]) => !(f in (doc ?? {}))));
        later.merge = true;
    }

    /**
     * A write that did not land: refused work is held apart and leaves the
     * screen, unreached work is queued. Returns whether it was refused.
     */
    function failed(write, err) {
        const verdict = classifyWriteError(err);
        lastError = err?.message ?? String(err);
        lastAdvice = verdict.advice;
        const current = stillCurrent(write);
        // Also when a newer patch has set every field again: it is still a patch.
        if (verdict.permanent) withdraw(keyOf(write.collection, write.id), write.seq, current?.doc);
        if (!current) return { ...verdict, overtaken: true };
        if (verdict.permanent) {
            const key = keyOf(write.collection, write.id);
            // A newer write waiting for the same document stays waiting.
            if ((pending.get(key)?.seq ?? 0) <= (write.seq ?? 0)) pending.delete(key);
            refused.set(key, { ...current, error: err, advice: verdict.advice });
            gaveUp = true;
            saved.save();
        } else {
            enqueue(current);
        }
        return verdict;
    }

    /** What landed is what the store says now, followed or not. */
    function landed(collection, id, doc, merge) {
        const held = fromStore.get(collection);
        if (!held) return;
        const next = { ...held };
        if (doc === null) delete next[id];
        else next[id] = merge ? { ...next[id], ...doc } : doc;
        fromStore.set(collection, next);
    }

    /** Drops a refused value from the cache so reads show what the store says. */
    function revert(collection) {
        const held = fromStore.get(collection);
        if (held) cache.set(collection, withPending(collection, held));
        else {
            // Never read, so the cache holds only what was written here.
            const next = { ...(cache.get(collection) ?? {}) };
            refused.forEach((w) => { if (w.collection === collection) delete next[w.id]; });
            cache.set(collection, next);
        }
        notify(collection);
    }

    /**
     * Own work and drafts written in bulk, from a file or under another name:
     * `[{key, doc} | {key, gone}]`, all or none. False where it was not stored.
     * Callers reload afterwards.
     */
    async function replaceOwn(changes) {
        await device.write(changes);
        adapter.recall?.();
        return !device.problem();
    }

    /**
     * Removes what this person holds that `match(path, id)` names, and leaves
     * what is published as it is. Where the two are not kept apart, the store is
     * theirs.
     */
    async function forget(match) {
        if (adapter.own) adapter.own.forget(match);
        else {
            for (const path of await adapter.collections()) {
                // One write a collection: one each is a transaction each.
                const gone = Object.keys(await adapter.load(path)).filter(id => match(path, id));
                if (gone.length) await adapter.commit(path, gone.map(id => ({ id, doc: null })));
            }
        }
        [...cache.keys()].forEach(path => invalidate(path));
    }

    /** Forgets this person's private copy of a document. */
    function dropPrivate(collection, id) {
        adapter.own?.drop(collection, id);
    }

    /**
     * A retry goes to the shared store or nowhere. Before the session is
     * restored a write would be filed as this person's own, reported as stored,
     * and would hide everybody's later changes to that document from him.
     */
    const mayPublish = () => !adapter.watch || !adapter.isExpert || adapter.isExpert();
    const SESSION_WAIT_MS = 2000;

    /** Tries everything parked. Called on a timer, and by hand from the UI. */
    async function flush() {
        sortByWho();
        if (!pending.size) return;
        if (!mayPublish()) {
            if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = null; flush(); }, SESSION_WAIT_MS);
            announce();
            return;
        }
        gaveUp = false;

        for (const key of [...pending.keys()]) {
            // Read as it is now: a newer write may have taken it over.
            const write = pending.get(key);
            if (!write) continue;
            // Another tab may have written over it, or sent it, since: what this
            // one holds is then older and must not be sent.
            const asked = saved.dealtWithElsewhere(write);
            if (asked && await asked) {
                pending.delete(key);
                continue;
            }
            // A newer write of this page may have taken its place in that moment.
            if (pending.get(key) !== write) continue;
            try {
                if (write.doc === null) await adapter.remove(write.collection, write.id);
                else if (write.merge && adapter.commit) {
                    await adapter.commit(write.collection, [{ id: write.id, doc: write.doc, merge: true }]);
                } else await adapter.set(write.collection, write.id, write.doc);
                const newest = pending.get(key) === write;
                if (newest) pending.delete(key);
                saved.save();
                lastError = null;
                landed(write.collection, write.id, write.doc, write.merge);
                // A refused write had been taken off the screen.
                if (newest && cache.has(write.collection)) {
                    const shown = cache.get(write.collection)?.[write.id];
                    applyLocal(write.collection, write.id,
                        write.doc === null || !write.merge ? write.doc : { ...shown, ...write.doc });
                }
            } catch (err) {
                const verdict = classifyWriteError(err);
                lastError = err?.message ?? String(err);
                lastAdvice = verdict.advice;

                const current = stillCurrent(write);
                const replaced = pending.get(key) !== write;
                if (!current) {
                    if (!replaced) pending.delete(key);
                    saved.save();
                    continue;
                }
                if (verdict.permanent) {
                    // Out of the queue, into `refused`. It can neither land
                    // nor leave, and leaving it in `pending` is what made
                    // withPending show it as stored for good.
                    if (!replaced) pending.delete(key);
                    refused.set(key, { ...current, error: err, advice: verdict.advice });
                    // The cache still holds the optimistic value; drop it so a
                    // read falls back to what the store actually says.
                    const held = fromStore.get(write.collection);
                    if (held) cache.set(write.collection, withPending(write.collection, held));
                    saved.save();
                    notify(write.collection);
                    gaveUp = true;
                    continue;
                }
                // A used-up allowance spends none of the tries an ordinary failure has.
                const attempts = write.attempts + (verdict.patient ? 0 : 1);
                // A newer write queued meanwhile keeps its place on top.
                if (replaced) enqueue(current);
                else pending.set(key, { ...current, attempts, patient: verdict.patient });
                saved.save();

                // A store that has JUDGED the write and refused it will refuse
                // it again. Spending four more attempts on that buries the
                // reason under "retrying", which is the one word that tells
                // somebody to sit and wait.
                if (attempts >= BACKOFF_MS.length && !verdict.patient) gaveUp = true;
            }
        }

        announce();
        if (pending.size && !gaveUp) scheduleRetry();
        if (gaveUp) {
            reportWriteError({
                collection: [...pending.values()][0]?.collection ?? null,
                pending: pending.size,
                error: new Error(lastError ?? 'write refused'),
            });
        }
    }

    /** Try again now, from a button. */
    function retryNow() {
        sortByWho();
        device.retry();
        saved.save();
        gaveUp = false;
        lastAdvice = null;
        // Refusals come back into the queue, because "the world may have
        // changed" is the whole reason this exists — signing in is exactly
        // what turns a permission-denied into a write that lands. They are
        // kept out of READS, not out of retries.
        // Through enqueue, which puts an older refusal underneath a newer write
        // already waiting.
        refused.forEach(w => enqueue(w));
        refused.clear();
        pending.forEach((w, k) => pending.set(k, { ...w, attempts: 0 }));
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        announce();
        return flush();
    }

    /**
     * Runs a write, and parks it rather than losing it when it is refused.
     *
     * The local change is NOT put back. That is the whole point: the screen
     * keeps what you did, and the queue keeps trying to make it true.
     */
    function attempt(collection, id, doc, op, run, merge) {
        let rejected = false;
        inFlight += 1;
        const settled = startSending(collection, id, doc, op, merge);
        saved.saveSoon();
        announce();
        return Promise.resolve(run())
            .then(() => { lastError = null; landed(collection, id, doc, merge); })
            .catch(err => {
                const verdict = failed({ collection, id, doc, op, merge, seq: settled.seq, by: settled.by }, err);
                // Reverted in the finally: until then the write is still in
                // `sending` and would be laid straight back on.
                rejected = verdict.permanent && !verdict.overtaken;
                reportWriteError({ collection, id, op, error: err, permanent: verdict.permanent, advice: verdict.advice });
            })
            .finally(() => {
                settled();
                if (rejected) revert(collection);
                saved.saveSoon();
                inFlight = Math.max(0, inFlight - 1);
                announce();
            });
    }

    function set(collection, id, doc, opts) {
        applyLocal(collection, id, doc);
        return attempt(collection, id, doc, 'set', () => adapter.set(collection, id, doc, opts), opts?.merge);
    }

    function update(collection, id, patch) {
        const merged = { ...(get(collection, id) ?? {}), ...patch };
        return set(collection, id, merged);
    }

    function remove(collection, id, opts) {
        applyLocal(collection, id, null);
        return attempt(collection, id, null, 'remove', () => adapter.remove(collection, id, opts));
    }

    /**
     * Several documents in one go — one adapter round trip, one notify.
     *
     * @param {object} [opts]
     * @param {boolean} [opts.mine]  this write is deliberately private — see
     *   layeredAdapter. A local-only backend ignores it; the layered one keeps
     *   the write out of the shared store however expert the writer is.
     */
    function commit(collection, changes, opts) {
        return writeBatch(changes.map(c => ({ ...c, collection })), 'commit',
            adapter.commit && (() => adapter.commit(collection, changes, opts)), opts?.app);
    }

    /**
     * Several documents across DIFFERENT collections, as one write, for two that
     * must land together or not at all (see claimBoard and orphanBoard, which
     * move a board and its author record as one unit).
     *
     * Items are { collection, id, doc }.
     */
    function commitMany(items, opts) {
        return writeBatch(items, 'commitMany', adapter.commitMany && (() => adapter.commitMany(
            items.map(({ collection, id, doc, merge }) => ({ path: collection, id, doc, merge })), opts)));
    }

    /**
     * Written now or not at all: never queued, and shown only once the store
     * has it. For what must not happen later, such as inviting somebody.
     */
    async function commitNow(items) {
        const written = await adapter.commitNow(items.map(({ collection, ...item }) => ({ path: collection, ...item })));
        written.forEach(({ path, id, doc, merge }) => {
            supersede(path, id, doc, merge);
            // A collection not held stays so: one document must not pass for all of it.
            if (cache.has(path)) applyLocal(path, id, doc && merge ? { ...cache.get(path)[id], ...doc } : doc);
        });
        saved.save();
        announce();
    }

    /** What both kinds of batch do around the adapter's own call, `send`. */
    function writeBatch(items, op, send, app) {
        const byCollection = new Map();
        items.forEach(({ collection, id, doc, merge }) => {
            if (!byCollection.has(collection)) byCollection.set(collection, { ...(cache.get(collection) ?? {}) });
            const next = byCollection.get(collection);
            if (doc === null) delete next[id];
            // A merge changes the fields named, in the cache as in the store, so
            // the two do not diverge over a field this caller never mentioned.
            else if (merge) next[id] = { ...(next[id] ?? {}), ...doc };
            else next[id] = doc;
        });
        byCollection.forEach((next, collection) => { cache.set(collection, next); notify(collection); });

        const write = send ? send() : Promise.all(items.map(c => (c.doc === null
            ? adapter.remove(c.collection, c.id)
            : adapter.set(c.collection, c.id, c.doc))));

        inFlight += 1;
        const settled = items.map(c => startSending(
            c.collection, c.id, c.doc, c.doc === null ? 'remove' : 'set', c.merge, app,
        ));
        const rejected = new Set();
        saved.saveSoon();
        announce();
        return Promise.resolve(write)
            .then(() => { lastError = null; items.forEach(c => landed(c.collection, c.id, c.doc, c.merge)); })
            .catch(err => {
                let verdict;
                items.forEach((c, i) => {
                    verdict = failed({
                        collection: c.collection, id: c.id, doc: c.doc, merge: c.merge,
                        op: c.doc === null ? 'remove' : 'set', seq: settled[i].seq, by: settled[i].by,
                    }, err);
                    if (verdict.permanent && !verdict.overtaken) rejected.add(c.collection);
                });
                reportWriteError({ collection: items[0]?.collection ?? null, id: null, op, error: err, permanent: verdict.permanent, advice: verdict.advice });
            })
            .finally(() => { settled.forEach(done => done()); rejected.forEach(revert); saved.saveSoon(); inFlight = Math.max(0, inFlight - 1); announce(); });
    }

    const scoped = new Map();
    const widening = new Map();

    /** Loads only the documents whose `field` array holds `value`. Before first load. */
    function scope(collection, field, value) {
        if (!adapter.scope || loaded.has(collection) || loading.has(collection)) return;
        scoped.set(collection, [field, value]);
        adapter.scope(collection, field, value);
    }

    /**
     * Loads the rest, once. Resolves at once when nothing was narrowed. Every
     * caller waits for the same load, and rejects with it if it fails.
     */
    function unscope(collection) {
        if (!scoped.has(collection)) return Promise.resolve();
        if (widening.has(collection)) return widening.get(collection);

        const load = (async () => {
            await loading.get(collection);
            const followed = watchers.has(collection);
            const held = loaded.has(collection)
                ? { shown: cache.get(collection), stored: fromStore.get(collection) }
                : null;
            stopWatching(collection);
            adapter.scope(collection, null);
            loaded.delete(collection);
            await ready(collection);
            const failed = adapter.readFailed?.(collection);
            if (failed) {
                adapter.scope(collection, ...scoped.get(collection));
                loaded.delete(collection);
                if (held) {
                    fromStore.set(collection, held.stored);
                    cache.set(collection, held.shown);
                    loaded.add(collection);
                    notify(collection);
                } else await ready(collection);
            } else scoped.delete(collection);
            if (followed) startWatching(collection);
            if (failed) {
                const error = new Error('Could not load every player.');
                reportWriteError({
                    collection, op: 'read', error, permanent: true,
                    advice: 'Could not load every player. Try again when online.',
                });
                throw error;
            }
        })().finally(() => widening.delete(collection));
        widening.set(collection, load);
        return load;
    }

    function clear(collection) {
        cache.delete(collection);
        loaded.delete(collection);
        loading.delete(collection);
        stopWatching(collection);
        notify(collection);
        return adapter.clear ? adapter.clear(collection) : Promise.resolve();
    }

    /** Called on every change to the collection, and once it first loads. */
    function subscribe(collection, fn) {
        if (!listeners.has(collection)) listeners.set(collection, new Set());
        listeners.get(collection).add(fn);
        return () => listeners.get(collection)?.delete(fn);
    }

    /** Drops the in-memory copy so the next `ready` re-reads. For a wipe. */
    function invalidate(collection) {
        stopWatching(collection);
        if (collection == null) { cache.clear(); fromStore.clear(); loaded.clear(); loading.clear(); }
        else { cache.delete(collection); fromStore.delete(collection); loaded.delete(collection); loading.delete(collection); unread.delete(collection); }
    }

    // Anything left from a previous visit is picked up before anything else
    // happens, so a reload resumes rather than forgets.
    /**
     * A page's start: opens this browser's store, takes up the person's own work
     * and unsent writes from it, then starts the backend. Awaited before the
     * first screen: everything read from here on is there.
     */
    async function start() {
        await device.open();
        adapter.recall?.();
        restoreQueue();
        return adapter.start?.();
    }

    return {
        ready, readyVia, ensureLoaded, docs, view, storedDocs, isLoaded, hasRead, published, readAt, collections, loadFailed, isLive, canSignIn, follow, get, all,
        refusedWrites, discardRefused, unsent, reread, dropPrivate, forget, scope, unscope, 
        set, update, remove, commit, commitMany, commitNow, clear, subscribe, invalidate,
        start, onWriteError, onSyncChange, syncState, retryNow, adapter, replaceOwn,
        identity, isExpert, isQueued, isLanded, isSending, hasUnread, rereadUnread, notRead, whoChanged,
        /** Changes fields of documents, the rest of each kept: `[{id, doc}]`. Through `commit`, as any write. */
        mergeDocs(collection, changes, opts) {
            return this.commit(collection, changes.map(c => ({ ...c, merge: true })), opts);
        },
    };
}

// The app's one repository, pointed at whatever VITE_BACKEND names. Chosen
// here rather than passed down, because every store imports this directly and
// threading an adapter through all of them would be a change to each of them
// for a decision none of them make.
export const repository = createRepository(createAdapter());
