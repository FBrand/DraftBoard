/**
 * An adapter over a shared one, holding two layers per collection:
 *
 *     shared    what the backend said
 *     mine      this person's own work, saved in this browser
 *
 * A read answers with both, `mine` on top. A write goes to the backend, or into
 * `mine` when this person may not publish it: a viewer does not write to the
 * shared data, they write over it. What is still in flight, what failed and what
 * was refused are the repository's business, not this module's.
 *
 * There is deliberately no `loadSync`: before the backend has answered, the only
 * thing to answer from is this person's own work, and that would read as an
 * empty board. A screen that draws early asks `peek`.
 */
// Both read storage when first loaded, so the prefix has to be in place before
// them, however the bundler splits the chunks.
import './storagePrefix';
import { readStored } from '../utils/readStored';

// How long a followed collection may stay silent before it counts as unread.
const PATIENCE = 10_000;

/**
 * @param {object} remote   the backend's adapter: load, set, remove, commit,
 *   commitMany, and watch where it can push
 * @param {object} [options]
 * @param {() => boolean} [options.canWrite]  whether this person's writes may be
 *   published. Asked on every write, never captured: signing in happens while the
 *   app is running.
 * @param {Function} [options.onRemoteError]
 * @param {object} [options.layer]  how `mine` lies over `shared` (viewerLayer);
 *   without it a document of one's own simply replaces the other
 */
export function createLayeredAdapter(remote, { canWrite, onRemoteError, layer: rules } = {}) {
    const shared = new Map();
    const mine = new Map();
    const listeners = new Map();
    const loading = new Map();

    const answered = new Set();   // the backend has spoken about these
    const read = new Set();       // load() need not ask again
    const errors = new Map();     // why a read failed
    const failed = new Set();     // the last read failed, or the listener died
    const first = new Map();      // the first answer of a followed one

    // ── This person's own work, on disk ─────────────────────────────────────
    // One key per backend, so a local build and a shared one cannot read each
    // other's.
    const OWN_KEY = `db_own_${remote.name}_v1`;
    // Unsent writes found in the file. They stay in it until the repository says
    // its queue holds them.
    let leftover = [];

    let pending = null;
    // As it is on disk.
    let kept = '{}';
    const ownWork = () => JSON.stringify(Object.fromEntries(mine));
    const saveListeners = new Set();
    let saveError = null;
    const saved = (error) => {
        if (!error && !saveError) return;
        saveError = error;
        saveListeners.forEach(fn => fn(error));
    };

    const writeOwn = () => {
        pending = null;
        try {
            const own = ownWork();
            globalThis.localStorage?.setItem(OWN_KEY, JSON.stringify({
                mine: Object.fromEntries(mine), unsent: leftover.length ? leftover : undefined, v: 4,
            }));
            kept = own;
            saved(null);
            return true;
        } catch (err) {
            saved(ownWork() !== kept ? err : null);
            return false;
        }
    };
    // Once per tick: it writes everything held, so once per change would grow
    // with the square of a loop.
    const rememberOwn = ({ now = false } = {}) => {
        if (now) { if (pending) clearTimeout(pending); writeOwn(); return; }
        pending ??= setTimeout(writeOwn, 0);
    };
    // A reload can follow a change at once, before the timer has run.
    globalThis.addEventListener?.('pagehide', () => { if (pending) rememberOwn({ now: true }); });

    const recallOwn = (name) => {
        try {
            const file = globalThis.localStorage ? readStored(name) : null;
            if (!file) return;
            const isShared = !!remote.watch;
            // Older than version 2 (before 22 December 2026): ignored.
            if (isShared && !(file.v >= 2)) return;
            // Before version 4 a play-along pick was a private copy of the whole
            // player and of the turn, which hide the lead's from then on.
            const picked = isShared && !(file.v >= 4);
            const work = docs => Object.fromEntries(Object.entries(docs)
                .filter(([, d]) => d?.k == null && d?.u == null));
            leftover.push(...(file.unsent ?? []).filter(c => c?.collection && c?.id !== undefined));
            Object.entries(file.mine ?? {}).forEach(([collection, docs]) => {
                if (picked && collection === 'draft_state') return;
                if (docs && typeof docs === 'object') mine.set(collection, picked && collection === 'players' ? work(docs) : docs);
            });
        } catch { /* unreadable is the same as absent */ }
    };

    // Remarks and prospects once had a second store with its own file.
    const SECOND = `db_own_store(${remote.name})_v1`;
    if (remote.watch && globalThis.localStorage?.getItem(SECOND)) {
        recallOwn(SECOND);
        recallOwn(OWN_KEY);
        // Gone only once what it held is in this one.
        if (writeOwn()) globalThis.localStorage.removeItem(SECOND);
    } else recallOwn(OWN_KEY);
    kept = ownWork();

    // ── Reading ─────────────────────────────────────────────────────────────
    const announce = (collection) => {
        listeners.get(collection)?.forEach((fn) => {
            try { fn(); } catch { /* a listener must not break a write */ }
        });
    };

    const view = (collection) => {
        const out = { ...(shared.get(collection) ?? {}) };
        Object.entries(mine.get(collection) ?? {}).forEach(([id, doc]) => {
            if (doc === null) delete out[id];
            else if (!out[id] || !rules) out[id] = doc;
            else if (!rules.covered(collection, doc, out[id])) out[id] = rules.read(collection, out[id], doc);
        });
        return out;
    };

    const absorb = (collection, docs) => {
        shared.set(collection, { ...(docs ?? {}) });
        answered.add(collection);
        failed.delete(collection);
    };

    /** Reads from the backend; calls at the same time share one read. */
    const ask = (collection) => {
        if (!loading.has(collection)) {
            loading.set(collection, Promise.resolve(remote.load(collection))
                .then((docs) => { absorb(collection, docs); announce(collection); },
                    (error) => { failed.add(collection); throw error; })
                .finally(() => loading.delete(collection)));
        }
        return loading.get(collection);
    };

    const unreachable = () => Object.assign(new Error('The database could not be reached.'), { code: 'unavailable' });

    // ── Writing ─────────────────────────────────────────────────────────────
    const keep = (changes) => {
        changes.forEach(({ collection, id, doc, merge }) => {
            const layer = { ...(mine.get(collection) ?? {}) };
            // A patch is applied to the document as it is shown.
            const under = view(collection)[id];
            const next = merge && doc ? { ...(under ?? {}), ...doc } : doc;
            layer[id] = next && rules ? rules.write(collection, next, shared.get(collection)?.[id]) : next;
            mine.set(collection, layer);
        });
        rememberOwn();
    };

    /** The backend's copy as it now is, so the screen does not wait to be told. */
    const applied = (changes) => {
        changes.forEach(({ collection, id, doc, merge }) => {
            const docs = { ...(shared.get(collection) ?? {}) };
            if (doc === null) delete docs[id];
            else docs[id] = merge ? { ...(docs[id] ?? {}), ...doc } : doc;
            shared.set(collection, docs);
        });
    };

    const publish = async (changes) => {
        const collections = [...new Set(changes.map(c => c.collection))];
        if (collections.length > 1 && remote.commitMany) {
            await remote.commitMany(changes.map(c => ({ path: c.collection, id: c.id, doc: c.doc, merge: c.merge })));
            return applied(changes);
        }
        for (const collection of collections) {
            const group = changes.filter(c => c.collection === collection);
            if (remote.commit) {
                await remote.commit(collection, group.map(({ id, doc, merge }) => ({ id, doc, merge })));
            } else {
                for (const { id, doc } of group) {
                    if (doc === null) await remote.remove(collection, id);
                    else await remote.set(collection, id, doc);
                }
            }
            applied(group);
        }
        return undefined;
    };

    /** `own`: deliberately this person's alone, however much they may publish. */
    async function write(changes, own = false) {
        const touched = new Set(changes.map(c => c.collection));
        if (own || (canWrite && !canWrite())) {
            keep(changes);
            touched.forEach(announce);
            return;
        }
        await publish(changes);
        touched.forEach(announce);
    }

    const adapter = {
        name: `layered(${remote.name})`,

        peek: view,

        /**
         * Both layers. The backend is asked once per collection: a second whole
         * read would replace what a listener has brought since. `reread` asks
         * again.
         */
        async load(path) {
            if (read.has(path)) {
                await first.get(path);
                // Followed and still silent after the wait: not read.
                if (!answered.has(path) && !errors.has(path)) errors.set(path, unreachable());
                return view(path);
            }
            try {
                await ask(path);
                read.add(path);
                errors.delete(path);
            } catch (err) {
                // Reported, then answered from what this person has, which is
                // why they still see their own work with the network gone.
                errors.set(path, err);
                onRemoteError?.(path, err);
            }
            return view(path);
        },

        set: (path, id, doc, opts) => write([{ collection: path, id, doc, merge: opts?.merge }], opts?.mine),
        remove: (path, id, opts) => write([{ collection: path, id, doc: null }], opts?.mine),
        commit: (path, changes, opts) => write(
            (changes ?? []).map(c => ({ collection: path, id: c.id, doc: c.doc, merge: c.merge })), opts?.mine),
        commitMany: (items, opts) => write(
            (items ?? []).map(c => ({ collection: c.path, id: c.id, doc: c.doc, merge: c.merge })), opts?.mine),

        /** Drops what the backend said and what is mine, for this collection. */
        async clear(path) {
            [shared, mine, loading, errors, first].forEach(m => m.delete(path));
            [answered, read, failed].forEach(s => s.delete(path));
            rememberOwn();
        },

        /** Reads a collection as several queries, for a backend that must. */
        queries(path, make) { remote.queries?.(path, make); },
        requery(path) { remote.requery?.(path); read.delete(path); },
        /** Narrows or widens a collection; the next load reads it afresh. */
        scope(path, field, value) { remote.scope?.(path, field, value); read.delete(path); },
        /** The next load asks the backend again. */
        reread(path) { read.delete(path); },

        /** A backend's list of what is wrong with its data, where it has one. */
        report: remote.report ?? null,
        signIn: !!remote.signIn,
        start: () => remote.start?.(),

        identity: () => remote.identity?.() ?? null,
        isExpert: () => (canWrite ? canWrite() : false),
        newAuthorId: taken => remote.newAuthorId?.(taken) ?? null,

        readFailed: path => failed.has(path) || (errors.has(path) && !answered.has(path)),
        readError: path => errors.get(path),

        /** Unsent writes an older build saved in the file, for the queue. */
        takeUnsent: () => [...leftover],
        /** The queue holds them now, so the file need not. */
        unsentSaved() {
            leftover = [];
            rememberOwn();
        },

        /** This person's own layer, for what only it can answer. */
        own: {
            /** Forgets this person's own copy of one document. */
            drop(collection, id) {
                const layer = mine.get(collection);
                if (!layer || !(id in layer)) return;
                const { [id]: _dropped, ...rest } = layer;
                mine.set(collection, rest);
                rememberOwn({ now: true });
                announce(collection);
            },
            /** Forgets everything of this person's own that `match(path, id)` names. */
            forget(match) {
                [...mine].forEach(([path, docs]) => {
                    const left = Object.entries(docs).filter(([id]) => !match(path, id));
                    if (left.length === Object.keys(docs).length) return;
                    if (left.length) mine.set(path, Object.fromEntries(left)); else mine.delete(path);
                    announce(path);
                });
                rememberOwn({ now: true });
            },
            /** Hears when the work cannot be kept (the error), and when it can again (null). */
            onSave(fn) {
                saveListeners.add(fn);
                if (saveError) fn(saveError);
                return () => saveListeners.delete(fn);
            },
            /** Writes it now. */
            save: () => rememberOwn({ now: true }),
        },
    };

    if (remote.watch) {
        adapter.watch = (path, onChange, onError) => {
            // Following is reading: a later load() must not replace what arrives.
            read.add(path);
            let arrived = () => {};
            if (!answered.has(path)) {
                first.set(path, new Promise((resolve) => {
                    arrived = () => { if (answered.has(path) || failed.has(path)) resolve(); };
                    setTimeout(resolve, PATIENCE);
                }));
            }
            // Own writes are announced too, so whoever follows hears them.
            const listener = () => { arrived(); onChange(view(path)); };
            if (!listeners.has(path)) listeners.set(path, new Set());
            listeners.get(path).add(listener);
            const stop = remote.watch(
                path,
                (docs) => { absorb(path, docs); announce(path); },
                (error) => {
                    failed.add(path);
                    errors.set(path, error);
                    onRemoteError?.(path, error);
                    // Whoever waits for the first answer has it now.
                    announce(path);
                    onError?.(error);
                },
            );
            return () => { listeners.get(path)?.delete(listener); stop?.(); };
        };
    }

    return adapter;
}
