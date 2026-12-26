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
 */
const NOTE = 'note_';
const keyOf = key => JSON.stringify(key);

let counter = 0;
/** Later is larger, across tabs as far as their clock can say. */
const nextVersion = () => { counter = (counter + 1) % 1000; return Date.now() * 1000 + counter; };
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
    let sending = null;
    let problem = null;
    let usable = true;
    let page = 0;   // a send begun before the last open() answers to nobody
    const listeners = new Set();
    const noteKey = `${NOTE}${tab}`;

    const report = (error) => {
        if (!error && !problem) return;
        problem = error;
        listeners.forEach(fn => fn(error));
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

    const send = () => {
        const mine = page;
        sending ??= Promise.resolve().then(async () => {
            const batch = queued;
            queued = [];
            if (!batch.length) return;
            if (!usable) throw new Error('This browser gives no storage.');
            await backing.write(batch);
            if (mine !== page) return;
            batch.forEach((change) => {
                if (unconfirmed.get(keyOf(change.key))?.v === change.v) unconfirmed.delete(keyOf(change.key));
            });
            writeNote();
            report(null);
        }).catch((error) => {
            if (mine !== page) return;
            // Still noted and in memory; tried again with the next change.
            queued = [...unconfirmed.values()];
            report(error);
        }).finally(() => {
            if (mine !== page) return;
            sending = null;
            if (queued.length && !problem) send();
        });
        return sending;
    };

    /** Applies `changes` ({ key, doc } or { key, gone: true, ifV? }) as one. */
    function write(changes) {
        if (!changes.length) return Promise.resolve();
        changes.forEach((change) => {
            const stamped = { ...change, doc: copy(change.doc), v: nextVersion() };
            apply(stamped);
            unconfirmed.set(keyOf(stamped.key), stamped);
            queued.push(stamped);
        });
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
            usable = false;
            report(error);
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
        // Ours first, so that nothing is only in a note about to be removed.
        writeNote();
        left.forEach(({ key }) => { try { if (key !== noteKey) notes().removeItem(key); } catch { /* ignore */ } });
        if (queued.length) await send();
    }

    function reset() {
        page += 1;
        sending = null;
        records.clear();
        unconfirmed.clear();
        queued = [];
        problem = null;
        usable = true;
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
            if (unconfirmed.has(keyOf(key)) || !usable) return record(key)?.v ?? null;
            try { return (await backing.read(key))?.v ?? null; } catch { return record(key)?.v ?? null; }
        },
        /** What stops changes being kept, or null. */
        problem: () => problem,
        /** Hears when the changes cannot be kept (the error), and when they can again (null). */
        onProblem(fn) {
            listeners.add(fn);
            if (problem) fn(problem);
            return () => listeners.delete(fn);
        },
        /** Tries again what could not be kept. */
        retry() {
            if (!problem) return send();
            usable = true;
            queued = [...unconfirmed.values()];
            return send();
        },
        /** Resolves once everything written so far has been tried. */
        settled: () => send(),
    };
}
