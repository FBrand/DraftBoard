/** The deviceStore's database: one IndexedDB per deployment, one object store. */
const STORE = 'records';

const done = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

export function indexedBacking(name, factory = () => globalThis.indexedDB) {
    let opening = null;
    const database = () => {
        opening ??= new Promise((resolve, reject) => {
            const request = factory().open(name, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(STORE);
            request.onsuccess = () => {
                // The browser may close it under an open page; the next use opens anew.
                request.result.onclose = () => { opening = null; };
                request.result.onversionchange = () => { request.result.close(); opening = null; };
                resolve(request.result);
            };
            request.onerror = () => reject(request.error);
        }).catch((error) => { opening = null; throw error; });
        return opening;
    };
    /** A connection closed unannounced says so only when used: opened again, once. */
    const transact = async (mode) => {
        try {
            return (await database()).transaction(STORE, mode);
        } catch (error) {
            if (error?.name !== 'InvalidStateError') throw error;
            opening = null;
            return (await database()).transaction(STORE, mode);
        }
    };
    const reading = async () => (await transact('readonly')).objectStore(STORE);

    return {
        async readAll() {
            const store = await reading();
            const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
            return keys.map((key, i) => ({ key, ...values[i] }));
        },

        async read(key) {
            return done((await reading()).get(key));
        },

        /** One transaction: all of it or none. */
        async write(changes) {
            const transaction = await transact('readwrite');
            const store = transaction.objectStore(STORE);
            changes.forEach(({ key, v, doc, gone, ifV }) => {
                if (!gone) { store.put({ v, doc }, key); return; }
                if (ifV == null) { store.delete(key); return; }
                const held = store.get(key);
                held.onsuccess = () => { if (held.result?.v === ifV) store.delete(key); };
            });
            await new Promise((resolve, reject) => {
                transaction.oncomplete = () => resolve();
                transaction.onabort = () => reject(transaction.error);
                transaction.onerror = () => reject(transaction.error);
            });
        },
    };
}
