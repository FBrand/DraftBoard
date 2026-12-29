/**
 * What is written down of the queue of writes.
 *
 * A queue in memory is a queue that a reload throws away, and a reload is
 * exactly what somebody does when the app seems stuck. So the pending writes
 * are written down in this browser — emphatically NOT the store they failed to
 * reach, and therefore still available when that store is not.
 *
 * This is the difference between "your change is being retried" and "your
 * change was being retried". Without it the promise of not losing work lasts
 * until the next refresh, which is not a promise.
 */
const QUEUE = 'queue';

export const keyOf = (collection, id) => `${collection}\u0000${id}`;

/** Where a queued write is kept: a refused one beside, not over, an unanswered one of the same document. */
export const queueRecordId = w => (w.refused ? `${w.id}\u0001refused` : w.id);

/** @param {() => object[]} options.writes  what has to be kept, as of now */
export function createSavedQueue({ device, writes }) {
    // What this page has put in the store: key -> { json, v }. Only those are
    // removed, and only at the version written, so another tab's newer change
    // for the same document stays.
    const noted = new Map();

    function save() {
        const kept = writes();
        if (!kept.length && !noted.size) return;
        const wanted = new Map(kept.map(w => [keyOf(w.collection, queueRecordId(w)), w]));
        const changes = [];
        wanted.forEach((w, key) => {
            const json = JSON.stringify(w);
            if (noted.get(key)?.json === json) return;
            const id = queueRecordId(w);
            changes.push({ key: [QUEUE, w.collection, id], doc: w });
            noted.set(key, { json, collection: w.collection, id });
        });
        noted.forEach((held, key) => {
            if (wanted.has(key)) return;
            changes.push({ key: [QUEUE, held.collection, held.id], gone: true, ifV: held.v });
            noted.delete(key);
        });
        device.write(changes);
        noted.forEach((held) => { held.v ??= device.version(QUEUE, held.collection, held.id); });
    }

    // After a send and after an answer, once per tick: it writes the whole
    // queue, and a write that settles within the tick needs no writing at all.
    // A failure is written down at once.
    let timer = null;
    function saveSoon() {
        timer ??= setTimeout(() => { timer = null; save(); }, 0);
    }
    globalThis.addEventListener?.('pagehide', () => {
        if (!timer) return;
        clearTimeout(timer);
        timer = null;
        save();
    });

    /** What an earlier page left, each with the id its record has. */
    function read() {
        const found = [];
        // By the record's own key: an earlier version kept a refused write under the plain id.
        device.records(QUEUE).forEach(({ key: [, , id], doc }) => {
            // Its number belonged to the last page's count. Unnumbered, it
            // gives way to anything written from now on.
            const { seq: _counted, ...write } = doc ?? {};
            if (!write.collection || !write.id) return;
            noted.set(keyOf(write.collection, id), { json: JSON.stringify(doc), collection: write.collection, id, v: device.version(QUEUE, write.collection, id) });
            found.push({ id, write });
        });
        return found;
    }

    /**
     * Whether another tab has written over this waiting write's record, or sent
     * it: then the note of it is forgotten. False at once where nothing was
     * noted, so that such a write is sent without waiting.
     */
    function dealtWithElsewhere({ collection, id }) {
        const key = keyOf(collection, id);
        const held = noted.get(key);
        if (!held?.v) return false;
        return device.storedVersion(QUEUE, collection, id).then((version) => {
            if (version === held.v) return false;
            noted.delete(key);
            return true;
        });
    }

    return { save, saveSoon, read, dealtWithElsewhere };
}
