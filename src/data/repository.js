/**
 * One way in and out of stored data, so the store underneath can change
 * without the app noticing.
 *
 * The interface is Firestore's, narrowed to what this app does: documents in
 * named collections, addressed by id, with where/orderBy/limit over them.
 * Swapping localStorage for Firestore should be a change of adapter.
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
 * The honest limitation: a failed write has already been shown as succeeded.
 * With localStorage that only happens on a full quota. With a network it will
 * happen for real, and this is where the rollback goes.
 */
// Both read storage when first loaded, so the prefix has to be in place before
// them, however the bundler splits the chunks.
import './storagePrefix';
import { readStored } from '../utils/readStored';
import { localAdapter } from './localAdapter';
import { createAdapter } from './backend';
import { classifyWriteError } from './writeErrors';

/**
 * @param {import('./types').Adapter} adapter
 */
export function createRepository(adapter = localAdapter) {
    const cache = new Map();       // collection -> { [id]: doc }
    const loading = new Map();     // collection -> Promise
    const listeners = new Map();   // collection -> Set<fn>

    const notify = (collection) => {
        listeners.get(collection)?.forEach(fn => {
            try { fn(cache.get(collection)); } catch { /* a listener must not break a write */ }
        });
    };

    /**
     * Whatever the store returned, with anything still queued laid on top.
     * A pending write is by definition newer than the store's answer.
     */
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

    function withPending(collection, docs) {
        const merged = { ...(docs ?? {}) };
        const lay = (w) => {
            if (w.collection !== collection) return;
            if (w.doc === null) delete merged[w.id];
            else if (w.merge) merged[w.id] = { ...(merged[w.id] ?? {}), ...w.doc };
            else merged[w.id] = w.doc;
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

    function startSending(collection, id, doc, op, merge) {
        if (id == null) return Object.assign(() => {}, { seq: 0 });
        const key = keyOf(collection, id);
        const seq = supersede(collection, id, doc, merge);
        const write = { collection, id, doc, op, merge, seq };
        sending.set(key, write);
        const done = () => { if (sending.get(key) === write) sending.delete(key); };
        done.seq = seq;
        return done;
    }

    /** An empty screen must not pass for an empty database. */
    function reportReadFailure(collection) {
        const error = adapter.readError?.(collection);
        // Refused is an answer: a viewer is not let into everything.
        if (!error || classifyWriteError(error, { canRefetch: !!adapter.watch }).reason === 'permission-denied') return false;
        reportWriteError({
            collection, id: null, op: 'read', error, permanent: false,
            advice: 'Could not load from the database, so what is on screen may be incomplete. Reload when online.',
        });
        return true;
    }

    /** Loads a collection into memory once. Returns a promise for the caller. */
    function ready(collection) {
        if (loaded.has(collection)) return Promise.resolve(cache.get(collection));
        if (loading.has(collection)) return loading.get(collection);

        const promise = adapter.load(collection).then(docs => {
            // A read the store could not answer must not count as loaded, or a
            // transient failure would be cached for the life of the page and
            // never retried.
            if (!adapter.readFailed?.(collection)) { loaded.add(collection); unread.delete(collection); }
            else if (reportReadFailure(collection)) unread.add(collection);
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
                cache.set(collection, withPending(collection, docs));
                notify(collection);
            },
            (err) => {
                // A denial (a board just went private, or an expert's own
                // access changed under him) is not an outage. Firestore's
                // own error code says which: `permission-denied` means the
                // rules judged this specific request and said no, and will
                // say no again forever, so retrying is pointless and raising
                // the same "Live updates stopped" alarm a real connectivity
                // failure gets would tell somebody his internet is broken
                // when the honest answer is "not for you". Stop quietly and
                // drop the stale cache instead of leaving the last thing he
                // was allowed to see on screen forever.
                if (classifyWriteError(err, { canRefetch: !!adapter.watch }).reason === 'permission-denied') {
                    invalidate(collection);
                    announce();
                    notify(collection);
                    return;
                }
                reportWriteError({
                    collection,
                    id: null,
                    op: 'watch',
                    error: err,
                    permanent: false,
                    advice: 'Live updates stopped. What is on screen is the last the store sent.',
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

    /**
     * Fills a collection a synchronous read has reached before `ready()`
     * finished — only possible against an adapter that can read synchronously,
     * which is to say a local one. Returns null when it can't, and then a
     * synchronous read honestly reports nothing.
     */
    function ensureLoaded(collection) {
        const hit = cache.get(collection);
        if (hit) return hit;
        if (!adapter.loadSync) return null;
        // Same merge as `ready`, and for the same reason: a queued write is
        // newer than anything the store can return. This is the door the app
        // actually comes through — a synchronous read during render beats the
        // asynchronous load every time — so leaving the merge out of it meant
        // a reload with unsaved work showed the OLD value while the queue
        // wrote the new one behind it.
        const answered = adapter.loadSync(collection) ?? {};
        fromStore.set(collection, answered);
        const docsNow = withPending(collection, answered);
        cache.set(collection, docsNow);
        return docsNow;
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
        const shared = adapter.remoteDocs?.(collection);
        if (shared !== undefined) return shared;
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
        persistQueue();
        touched.forEach(notify);
        announce();
        return n;
    }

    /** Synchronous read. Null until the collection has loaded. */
    function docs(collection) {
        return ensureLoaded(collection);
    }

    /**
     * Whether this collection can be read synchronously yet.
     *
     * "Nothing here" and "not loaded yet" are the same empty array to every
     * caller, and against a local adapter they always will be — loadSync fills
     * the cache on the spot. Against a remote one they are different answers
     * to different questions, and a caller that cannot tell them apart reports
     * the wrong one: the add form would show "no matching players" while the
     * registry was still arriving, and let somebody add a duplicate of a player
     * it simply had not seen yet.
     */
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

    function isLoaded(collection) {
        return cache.has(collection) || !!adapter.loadSync;
    }

    /** Whether the store has answered. A write made before that fills the cache too. */
    function hasRead(collection) {
        return loaded.has(collection) || !!adapter.loadSync;
    }

    /**
     * Whether the last load of this collection failed to reach the store.
     *
     * For callers that must not mistake "could not read" for "nothing there".
     * Always false against a store that cannot fail to be reached.
     */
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

    /** Reads a collection from the store again. */
    async function reread(collection) {
        await loading.get(collection);
        adapter.reread?.(collection);
        loaded.delete(collection);
        await ready(collection);
    }

    function loadFailed(collection) {
        return adapter.readFailed?.(collection) ?? false;
    }

    /**
     * Who is acting, what a new author's id should be, and whether this
     * person's writes will be accepted — all three forwarded from the
     * adapter, because all three are things only the backend knows.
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

    function newAuthorId(taken) {
        return adapter.newAuthorId?.(taken) ?? null;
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

    const OPS = {
        '==': (a, b) => a === b,
        '!=': (a, b) => a !== b,
        '<': (a, b) => a < b,
        '<=': (a, b) => a <= b,
        '>': (a, b) => a > b,
        '>=': (a, b) => a >= b,
        'in': (a, b) => Array.isArray(b) && b.includes(a),
        'array-contains': (a, b) => Array.isArray(a) && a.includes(b),
    };

    /**
     * where / orderBy / limit over the in-memory copy. Same call shape a
     * Firestore query takes, so the call sites don't change when the work
     * moves server-side — there it becomes an indexed query instead of a scan.
     */
    function query(collection, { where = [], orderBy = null, limit = null } = {}) {
        let rows = all(collection);

        where.forEach(([field, op, value]) => {
            const test = OPS[op];
            if (!test) throw new Error(`Unsupported query operator: ${op}`);
            rows = rows.filter(row => test(row?.[field], value));
        });

        if (orderBy) {
            const { field, direction = 'asc' } = orderBy;
            const sign = direction === 'desc' ? -1 : 1;
            rows = [...rows].sort((a, b) => {
                const x = a?.[field];
                const y = b?.[field];
                // Missing values sort last whichever way the sort runs: "not
                // recorded" is not a small value, it is no value.
                if (x == null && y == null) return 0;
                if (x == null) return 1;
                if (y == null) return -1;
                return (x < y ? -1 : x > y ? 1 : 0) * sign;
            });
        }

        return limit == null ? rows : rows.slice(0, limit);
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

    // ── The queue outlives the tab ────────────────────────────────────────
    //
    // A queue in memory is a queue that a reload throws away, and a reload is
    // exactly what somebody does when the app seems stuck. So the pending
    // writes are written down — to localStorage, which is emphatically NOT
    // the store they failed to reach, and is therefore still available when
    // that store is not.
    //
    // This is the difference between "your change is being retried" and "your
    // change was being retried". Without it the promise of not losing work
    // lasts until the next refresh, which is not a promise.
    const QUEUE_KEY = 'pending_writes_v1';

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
        sending.forEach((w, k) => byKey.set(k, { ...w, attempts: 0 }));
        // Refusals are written down too, flagged, so a reload does not quietly
        // discard work the store rejected. Losing it on refresh is the same
        // silent revert that dropping it from reads would have been.
        refused.forEach((w, k) => byKey.set(k, {
            collection: w.collection, id: w.id, doc: w.doc, op: w.op, merge: w.merge, attempts: 0, refused: true,
        }));
        return [...byKey.values()];
    }

    // Whether the key is actually out there. Without this, every settled write
    // pays a removeItem to delete a queue that was never written — and against
    // localStorage, where writes land before the promise resolves, that is
    // EVERY write, to protect against a loss that cannot happen there.
    //
    // Not justified by a benchmark: boot blocking is far too noisy to see this
    // (the same build measured against itself spread 7191-8872ms). It is
    // justified by mechanism — no storage call is made at all on a path that
    // has nothing to write down.
    let queueOnDisk = false;

    function persistQueue() {
        try {
            // The overwhelmingly common case: nothing refused, nothing in
            // flight, nothing on disk. Measured at 114ms of boot before this
            // early-out — every settled write rebuilt a Map to discover it had
            // nothing to say. Seeding a season settles hundreds of writes.
            if (!pending.size && !sending.size && !queueOnDisk) return;
            const all = unlanded();
            if (!all.length) {
                if (queueOnDisk) { localStorage.removeItem(QUEUE_KEY); queueOnDisk = false; }
                return;
            }
            localStorage.setItem(QUEUE_KEY, JSON.stringify(all));
            queueOnDisk = true;
        } catch { /* if even this fails, the in-memory queue is all there is */ }
    }

    // A write is only worth writing down once it is slow enough to be in doubt.
    // Against localStorage nothing ever reaches this; against a store that has
    // gone quiet, everything does.
    const GRACE_MS = 250;
    function persistIfStillSending() {
        const timer = setTimeout(persistQueue, GRACE_MS);
        return () => clearTimeout(timer);
    }

    /** Writes an older build never sent: a person chooses what happens to them. */
    function sendStranded() {
        (adapter.store?.takeStranded() ?? []).forEach(({ collection, id, doc, merge }) => {
            enqueue({ collection, id, doc, merge, op: doc === null ? 'remove' : 'set' });
        });
        return flush();
    }

    function discardStranded() {
        const n = adapter.store?.takeStranded().length ?? 0;
        announce();
        return n;
    }

    function restoreQueue() {
        // What the layered store still holds unsent is retried with the rest.
        (adapter.store?.pending() ?? []).forEach(({ collection, id, doc, merge }) => {
            pending.set(keyOf(collection, id), {
                collection, id, doc, merge, op: doc === null ? 'remove' : 'set', attempts: 0,
            });
        });
        if (pending.size) scheduleRetry();

        let saved = null;
        try { saved = readStored(QUEUE_KEY); } catch { saved = null; }
        if (!Array.isArray(saved) || !saved.length) return;

        queueOnDisk = true;
        saved.forEach(({ seq: _counted, ...w }) => {
            // Its number belonged to the last page's count. Unnumbered, it
            // gives way to anything written from now on.
            if (!w?.collection || !w?.id) return;
            const key = keyOf(w.collection, w.id);
            if (w.refused) refused.set(key, { ...w });
            else pending.set(key, { ...w, attempts: 0 });
        });

        // Deliberately NOT applied to the cache here. Putting them in would
        // make `cache.has(collection)` true, and `ready()` takes that as "this
        // collection is loaded" and skips the store entirely — a restored
        // queue of two rows became the whole depth chart, and a reload with an
        // unsaved change dropped 84 of 91 players. They are merged on top when
        // the collection actually loads; see `ready`.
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

    const keyOf = (collection, id) => `${collection}\u0000${id}`;

    // This person's own work that the browser would not keep.
    let unsaved = null;

    /** What the UI shows: are we saved, saving, behind, or beaten. */
    function syncState() {
        if (unsaved) return { state: 'failed', unsaved: true, pending: pending.size, refused: 0, error: null, advice: unsaved };
        const stranded = adapter.store?.stranded().length ?? 0;
        if (stranded && !refused.size && !pending.size && !inFlight && !gaveUp) {
            return { state: 'stranded', stranded, pending: 0, refused: 0, error: null, advice: null };
        }
        if (refused.size) {
            return {
                state: 'failed', pending: pending.size, refused: refused.size,
                error: lastError, advice: lastAdvice,
            };
        }
        if (gaveUp) return { state: 'failed', pending: pending.size, refused: 0, error: lastError, advice: lastAdvice };
        if (pending.size) return { state: 'retrying', pending: pending.size, refused: 0, error: lastError, advice: lastAdvice };
        if (inFlight) return { state: 'saving', pending: 0, refused: 0, error: null, advice: null };
        return { state: 'saved', pending: 0, refused: 0, error: null, advice: null };
    }

    /** Whether something the app asked for has still not been read. */
    function hasUnread() {
        return unread.size > 0;
    }

    /** Whether a write to this document is still waiting to be sent again. */
    function isQueued(collection, id) {
        return pending.has(keyOf(collection, id));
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
    function enqueue({ collection, id, doc, op, merge, seq = 0 }) {
        const key = keyOf(collection, id);
        const held = pending.get(key);
        const attempts = held?.attempts ?? 0;
        let next = { collection, id, doc, op, merge, seq, attempts };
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
        persistQueue();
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
     * A write that did not land: refused work is held apart and leaves the
     * screen, unreached work is queued. Returns whether it was refused.
     */
    function failed(write, err) {
        const verdict = classifyWriteError(err, { canRefetch: !!adapter.watch });
        lastError = err?.message ?? String(err);
        lastAdvice = verdict.advice;
        const current = stillCurrent(write);
        if (!current) return { ...verdict, overtaken: true };
        if (verdict.permanent) {
            const key = keyOf(write.collection, write.id);
            // A newer write waiting for the same document stays waiting.
            if ((pending.get(key)?.seq ?? 0) <= (write.seq ?? 0)) pending.delete(key);
            refused.set(key, { ...current, error: err, advice: verdict.advice });
            gaveUp = true;
            persistQueue();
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

    /** Forgets this person's private copy of a document. */
    function dropPrivate(collection, id) {
        adapter.store?.dropMine(collection, id);
    }

    /** A direct store write is about to replace whatever was waiting. */
    function superseding({ collection, id, doc, merge }) {
        const seq = supersede(collection, id, doc, merge);
        persistQueue();
        return seq;
    }

    /** For writes made to the store directly — remarks, prospects, stages. */
    function writeFailed({ collection, id, doc, merge }, error, seq) {
        const write = { collection, id, doc, op: doc === null ? 'remove' : 'set', merge, seq };
        const verdict = failed(write, error);
        if (verdict.permanent) revert(collection);
        announce();
        reportWriteError({ collection, id, op: write.op, error, permanent: verdict.permanent, advice: verdict.advice });
    }

    /** Tries everything parked. Called on a timer, and by hand from the UI. */
    /**
     * A retry goes to the shared store or nowhere. Before the session is
     * restored a write would be filed as this person's own, reported as stored,
     * and would hide everybody's later changes to that document from him.
     */
    const mayPublish = () => !adapter.watch || !adapter.isExpert || adapter.isExpert();
    const SESSION_WAIT_MS = 2000;

    async function flush() {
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
            try {
                if (write.doc === null) await adapter.remove(write.collection, write.id);
                else if (write.merge && adapter.commit) {
                    await adapter.commit(write.collection, [{ id: write.id, doc: write.doc, merge: true }]);
                } else await adapter.set(write.collection, write.id, write.doc);
                const newest = pending.get(key) === write;
                if (newest) pending.delete(key);
                persistQueue();
                lastError = null;
                landed(write.collection, write.id, write.doc, write.merge);
                // A refused write had been taken off the screen.
                if (newest && cache.has(write.collection)) {
                    const shown = cache.get(write.collection)?.[write.id];
                    applyLocal(write.collection, write.id,
                        write.doc === null || !write.merge ? write.doc : { ...shown, ...write.doc });
                }
            } catch (err) {
                const verdict = classifyWriteError(err, { canRefetch: !!adapter.watch });
                lastError = err?.message ?? String(err);
                lastAdvice = verdict.advice;

                const current = stillCurrent(write);
                const replaced = pending.get(key) !== write;
                if (!current) {
                    if (!replaced) pending.delete(key);
                    persistQueue();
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
                    persistQueue();
                    notify(write.collection);
                    gaveUp = true;
                    continue;
                }
                // A used-up allowance spends none of the tries an ordinary failure has.
                const attempts = write.attempts + (verdict.patient ? 0 : 1);
                // A newer write queued meanwhile keeps its place on top.
                if (replaced) enqueue(current);
                else pending.set(key, { ...current, attempts, patient: verdict.patient });
                persistQueue();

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

    /**
     * Throws the queue away, on purpose.
     *
     * The queue exists so that work is never lost to a store that is merely
     * unreachable, and every other path here protects it. This one is for the
     * case that protection turns against the person: a write the store has
     * JUDGED and refused will be refused every time, so it can neither land
     * nor leave — and until it does both, withPending lays it over the store's
     * own answer on every read. That is not a safety net. That is somebody
     * being shown their own rejected copy of a board belonging to somebody
     * else, for good.
     *
     * "Try again" cannot fix it and neither can a reload, because the queue
     * outlives the tab by design. Discarding is the only way out, so it is
     * offered — once the app has actually given up, never while a write still
     * has a chance of landing.
     *
     * The local cache still holds the refused values: applyLocal put them
     * there before the store ever saw them, and taking them out here would
     * mean invalidating collections that may have live watchers on them,
     * which stopWatching does not put back. So the caller reloads instead.
     * The queue is gone from localStorage by then, and the app comes up
     * reading the store.
     */
    function discardPending() {
        const count = pending.size;
        if (!count) return 0;
        pending.forEach(p => adapter.store?.drop(p.collection, p.id));
        pending.clear();
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        gaveUp = false;
        lastError = null;
        lastAdvice = null;
        // Nothing pending now, so this removes the stored queue — unless
        // something is still in flight, which is still worth writing down.
        persistQueue();
        announce();
        return count;
    }

    /** Try again now, from a button. */
    function retryNow() {
        adapter.store?.saveOwn?.();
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
        const cancelPersist = persistIfStillSending();
        announce();
        return Promise.resolve(run())
            .then(() => { lastError = null; landed(collection, id, doc, merge); })
            .catch(err => {
                const verdict = failed({ collection, id, doc, op, merge, seq: settled.seq }, err);
                // Reverted in the finally: until then the write is still in
                // `sending` and would be laid straight back on.
                rejected = verdict.permanent && !verdict.overtaken;
                reportWriteError({ collection, id, op, error: err, permanent: verdict.permanent, advice: verdict.advice });
            })
            .finally(() => {
                cancelPersist();
                settled();
                if (rejected) revert(collection);
                persistQueue();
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

    /** Several documents in one go — one adapter round trip, one notify. */
    /**
     * @param {object} [opts]
     * @param {boolean} [opts.mine]  this write is deliberately private — see
     *   storeAdapter. A local-only backend ignores it; the store keeps the
     *   write out of the shared store however expert the writer is.
     */
    function commit(collection, changes, opts) {
        const current = cache.get(collection) ?? {};
        const next = { ...current };
        changes.forEach(({ id, doc, merge }) => {
            if (doc === null) delete next[id];
            else if (merge) next[id] = { ...(next[id] ?? {}), ...doc };
            else next[id] = doc;
        });
        cache.set(collection, next);
        notify(collection);

        const write = adapter.commit
            ? adapter.commit(collection, changes, opts)
            : Promise.all(changes.map(c => (c.doc === null
                ? adapter.remove(collection, c.id)
                : adapter.set(collection, c.id, c.doc))));

        inFlight += 1;
        const settled = changes.map(c => startSending(
            collection, c.id, c.doc, c.doc === null ? 'remove' : 'set', c.merge,
        ));
        const rejected = new Set();
        const cancelPersist = persistIfStillSending();
        announce();
        return Promise.resolve(write)
            .then(() => { lastError = null; changes.forEach(c => landed(collection, c.id, c.doc, c.merge)); })
            .catch(err => {
                let verdict;
                changes.forEach((c, i) => {
                    verdict = failed({
                        collection: collection, id: c.id, doc: c.doc, merge: c.merge,
                        op: c.doc === null ? 'remove' : 'set', seq: settled[i].seq,
                    }, err);
                    if (verdict.permanent && !verdict.overtaken) rejected.add(collection);
                });
                reportWriteError({ collection: collection, id: null, op: 'commit', error: err, permanent: verdict.permanent, advice: verdict.advice });
            })
            .finally(() => { cancelPersist(); settled.forEach(done => done()); rejected.forEach(revert); persistQueue(); inFlight = Math.max(0, inFlight - 1); announce(); });
    }

    /**
     * Several documents across DIFFERENT collections, as one write —
     * commit() only ever spanned one collection because that was this
     * function's own shape, not a limit Firestore itself has (its writeBatch
     * always could cross collections; see firebaseAdapter.js commitMany).
     * Needed wherever two documents in different collections must land
     * together or not at all — see boardRegistry.js claimBoard()/
     * orphanBoard(), which move a board and its author record as one unit.
     *
     * Items are { collection, id, doc }. Mirrors commit() item for item,
     * generalised to a per-item collection instead of one shared collection.
     */
    function commitMany(items, opts) {
        const byCollection = new Map();
        items.forEach(({ collection, id, doc, merge }) => {
            if (!byCollection.has(collection)) byCollection.set(collection, { ...(cache.get(collection) ?? {}) });
            const next = byCollection.get(collection);
            if (doc === null) delete next[id];
            // A merge changes the fields named. Applied to the cache the same
            // way it will be applied to the store, so the two do not diverge
            // over a field this caller never mentioned.
            else if (merge) next[id] = { ...(next[id] ?? {}), ...doc };
            else next[id] = doc;
        });
        byCollection.forEach((next, collection) => { cache.set(collection, next); notify(collection); });

        const write = adapter.commitMany
            ? adapter.commitMany(items.map(({ collection, id, doc, merge }) => ({ path: collection, id, doc, merge })), opts)
            : Promise.all(items.map(c => (c.doc === null
                ? adapter.remove(c.collection, c.id)
                : adapter.set(c.collection, c.id, c.doc))));

        inFlight += 1;
        const settled = items.map(c => startSending(
            c.collection, c.id, c.doc, c.doc === null ? 'remove' : 'set', c.merge,
        ));
        const rejected = new Set();
        const cancelPersist = persistIfStillSending();
        announce();
        return Promise.resolve(write)
            .then(() => { lastError = null; items.forEach(c => landed(c.collection, c.id, c.doc, c.merge)); })
            .catch(err => {
                let verdict;
                items.forEach((c, i) => {
                    verdict = failed({
                        collection: c.collection, id: c.id, doc: c.doc, merge: c.merge,
                        op: c.doc === null ? 'remove' : 'set', seq: settled[i].seq,
                    }, err);
                    if (verdict.permanent && !verdict.overtaken) rejected.add(c.collection);
                });
                reportWriteError({ collection: items[0]?.collection ?? null, id: null, op: 'commitMany', error: err, permanent: verdict.permanent, advice: verdict.advice });
            })
            .finally(() => { cancelPersist(); settled.forEach(done => done()); rejected.forEach(revert); persistQueue(); inFlight = Math.max(0, inFlight - 1); announce(); });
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
    restoreQueue();
    adapter.store?.onOwnSave?.((error) => {
        unsaved = error
            ? 'This browser\'s storage is full, so your changes are not being kept. Free some space, then try again.'
            : null;
        announce();
    });

    return {
        ready, readyVia, ensureLoaded, docs, storedDocs, isLoaded, hasRead, collections, loadFailed, isLive, follow, get, all, query,
        refusedWrites, discardRefused, reread, dropPrivate, writeFailed, superseding, scope, unscope, sendStranded, discardStranded,
        set, update, remove, commit, commitMany, clear, subscribe, invalidate,
        onWriteError, onSyncChange, syncState, retryNow, discardPending, adapter,
        identity, newAuthorId, isExpert, isQueued, hasUnread,
    };
}

// The app's one repository, pointed at whatever VITE_BACKEND names. Chosen
// here rather than passed down, because every store imports this directly and
// threading an adapter through all of them would be a change to each of them
// for a decision none of them make.
export const repository = createRepository(createAdapter());
