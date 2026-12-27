/**
 * What this browser keeps, one record per document: `area`, `collection`, `id`.
 *
 * Everything is loaded at open(), so reading is immediate. A write goes to
 * memory, to a note in localStorage, and to the backing database in one
 * transaction per turn. The note is what survives a reload that comes before
 * the database has confirmed (measured: a large change is otherwise lost); it
 * is applied at the next open and removed once confirmed. One note per tab, or
 * two tabs would overwrite each other's.
 *
 * A version on every record decides between an old note and a newer record.
 *
 * A database that could not be read is not an empty one. Until it has been read,
 * what is written stays in memory: it was made over nothing, and must not reach
 * the database or a note that the next page would lay over what is there.
 */
const NOTE = 'note_';
const keyOf = key => JSON.stringify(key);
const copy = doc => (doc && typeof doc === 'object' ? structuredClone(doc) : doc);

/**
 * @param {object} backing  `readAll()` -> [{ key, v, doc }], `read(key)`,
 *   `write([{ key, v, doc, gone, ifV }])`, each resolving once it is durable
 * @param {object} [options]
 * @param {() => Storage} [options.notes]
 * @param {string} [options.tab]
 */
export function createDeviceStore(backing, {
    notes = () => globalThis.localStorage,
    tab = Math.random().toString(36).slice(2, 10),
} = {}) {
    const records = new Map();      // area + collection -> Map id -> { key, v, doc }
    const unconfirmed = new Map();  // key -> the change not yet confirmed
    let queued = [];
    let leftBehind = [];   // earlier pages' notes, not yet stored at open()
    let chain = Promise.resolve();   // one write after another
    let problem = null;
    let read = true;
    let highest = 0;   // the latest version seen, so that a clock set back changes nothing
    let page = 0;   // a send begun before the last open() answers to nobody
    const listeners = new Set();
    const writers = new Set();
    const noteKey = `${NOTE}${tab}`;

    const report = (error) => {
        if (!error && !problem) return;
        problem = error;
        listeners.forEach(fn => fn(error));
    };

    /** Later is larger, across tabs as far as their clock can say. */
    const nextVersion = () => {
        highest = Math.max(Date.now() * 1000, highest + 1);
        return highest;
    };

    const at = ([area, collection]) => keyOf([area, collection]);
    const record = key => records.get(at(key))?.get(key[2]);

    // Where the note cannot be written the database goes on alone.
    const writeNote = () => {
        try {
            if (unconfirmed.size) notes()?.setItem(noteKey, JSON.stringify([...unconfirmed.values()]));
            else notes()?.removeItem(noteKey);
        } catch { /* full or refused */ }
    };

    /** `ifV`: remove only if nobody has written it since that version. */
    const apply = ({ key, v, doc, gone, ifV }) => {
        highest = Math.max(highest, v ?? 0);
        if (gone && ifV != null && record(key)?.v !== ifV) return;
        const place = at(key);
        if (gone) {
            records.get(place)?.delete(key[2]);
            if (!records.get(place)?.size) records.delete(place);
        } else {
            if (!records.has(place)) records.set(place, new Map());
            records.get(place).set(key[2], { key, v, doc });
        }
    };

    /** Writes what is waiting. Resolves once that has been stored, or has failed. */
    const flush = async (mine) => {
        if (mine !== page) return;
        const batch = queued;
        queued = [];
        if (!batch.length) return;
        try {
            await backing.write(batch);
            if (mine !== page) return;
            batch.forEach((change) => {
                if (unconfirmed.get(keyOf(change.key))?.v === change.v) unconfirmed.delete(keyOf(change.key));
            });
            writeNote();
            report(null);
            // Stored now, so an old note can no longer bring back what is deleted next.
            if (!unconfirmed.size) drop(leftBehind.splice(0));
        } catch (error) {
            if (mine !== page) return;
            // Still noted and in memory; tried again with the next change.
            queued = [...unconfirmed.values()];
            report(error);
        }
    };

    // The first link after a turn takes everything written in it.
    const send = () => {
        const mine = page;
        chain = chain.then(() => flush(mine));
        return chain;
    };

    const drop = keys => keys.forEach((key) => {
        try { if (key !== noteKey) notes().removeItem(key); } catch { /* ignore */ }
    });

    /** Applies `changes` ({ key, doc } or { key, gone: true, ifV? }) as one. */
    function write(changes) {
        if (!changes.length) return Promise.resolve();
        writers.forEach(fn => fn(changes));
        changes.forEach((change) => {
            const stamped = { ...change, doc: copy(change.doc), v: nextVersion() };
            apply(stamped);
            if (!read) return;
            unconfirmed.set(keyOf(stamped.key), stamped);
            queued.push(stamped);
        });
        if (!read) return Promise.resolve();
        writeNote();
        return send();
    }

    /** The notes pages left: what they had not had confirmed. */
    const leftNotes = () => {
        const out = [];
        try {
            const store = notes();
            for (let i = 0; i < (store?.length ?? 0); i += 1) {
                const key = store.key(i);
                if (!key?.startsWith(NOTE)) continue;
                try {
                    out.push({ key, changes: JSON.parse(store.getItem(key)) ?? [] });
                } catch { /* unreadable is the same as absent */ }
            }
        } catch { /* no storage */ }
        return out;
    };

    /** A page's start: reads everything, then what was noted and not confirmed. */
    async function open() {
        reset();
        try {
            (await backing.readAll()).forEach(r => apply(r));
        } catch (error) {
            read = false;
            report(error);
            return;
        }
        const left = leftNotes();
        left.flatMap(note => note.changes)
            .filter(c => Array.isArray(c?.key))
            .sort((a, b) => a.v - b.v)
            .forEach((change) => {
                if (!(change.v > (record(change.key)?.v ?? 0))) return;
                apply(change);
                unconfirmed.set(keyOf(change.key), change);
                queued.push(change);
            });
        writeNote();
        if (queued.length) await send();
        // Only once it is stored: our own note may not have been written.
        const keys = left.map(note => note.key);
        if (problem) leftBehind = keys; else drop(keys);
    }

    function reset() {
        page += 1;
        chain = Promise.resolve();
        records.clear();
        unconfirmed.clear();
        queued = [];
        leftBehind = [];
        problem = null;
        read = true;
        highest = 0;   // a new page learns it again from what it reads
    }

    const all = () => [...records.values()].flatMap(byId => [...byId.values()]);

    return {
        open,
        write,
        reset,
        put: (area, collection, id, doc) => write([{ key: [area, collection, id], doc }]),
        remove: (area, collection, id) => write([{ key: [area, collection, id], gone: true }]),
        get: (area, collection, id) => copy(record([area, collection, id])?.doc),
        version: (area, collection, id) => record([area, collection, id])?.v ?? null,
        /** The documents of one collection, by id. */
        collection: (area, collection) => Object.fromEntries(
            [...records.get(keyOf([area, collection]))?.values() ?? []].map(r => [r.key[2], copy(r.doc)])),
        /** Which collections of an area hold anything. */
        collections: area => [...records.keys()].map(k => JSON.parse(k)).filter(([a]) => a === area).map(([, c]) => c),
        /** Every record, or every one of an area, as { key, doc }. */
        records: area => all().filter(r => area === undefined || r.key[0] === area).map(r => ({ key: r.key, doc: copy(r.doc) })),
        /** The version another tab may have written since: the database's, or ours while unconfirmed. */
        async storedVersion(area, collection, id) {
            const key = [area, collection, id];
            if (unconfirmed.has(keyOf(key)) || !read) return record(key)?.v ?? null;
            try { return (await backing.read(key))?.v ?? null; } catch { return record(key)?.v ?? null; }
        },
        /** Whether the database has been read: without that, what is here is not what is kept. */
        readable: () => read,
        /** Hears of every write made through this page. */
        onWrite(fn) {
            writers.add(fn);
            return () => writers.delete(fn);
        },
        /** What stops changes being kept, or null. */
        problem: () => problem,
        /** Hears when the changes cannot be kept (the error), and when they can again (null). */
        onProblem(fn) {
            listeners.add(fn);
            if (problem) fn(problem);
            return () => listeners.delete(fn);
        },
        /** Tries again what could not be kept. A database never read needs a new page, not this. */
        retry() {
            if (problem) queued = [...unconfirmed.values()];
            return send();
        },
        /** Resolves once everything written so far has been tried. */
        settled: () => send(),
    };
}
