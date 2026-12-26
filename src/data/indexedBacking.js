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
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        }).catch((error) => { opening = null; throw error; });
        return opening;
    };
    const reading = async () => (await database()).transaction(STORE, 'readonly').objectStore(STORE);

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
            const transaction = (await database()).transaction(STORE, 'readwrite');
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
