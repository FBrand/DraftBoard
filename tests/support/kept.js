/**
 * What the app keeps in the browser, for a test to look at: settings from
 * localStorage, and the data from the browser database under the names it had
 * when it was localStorage (`db_<collection>`, `db_own_<name>_v1`,
 * `own_draft_<season>`, `pending_writes_v1`).
 */

/** Runs in the page. */
async function openStorage() {
    const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const name = (await indexedDB.databases()).map(d => d.name).find(n => n.startsWith('draftboard_'));
    const db = name ? await request(indexedDB.open(name)) : null;
    const read = () => db.transaction('records').objectStore('records');
    const [keys, values] = db ? await Promise.all([request(read().getAllKeys()), request(read().getAll())]) : [[], []];
    const held = {};
    keys.forEach(([area, collection, id], i) => {
        const doc = values[i].doc;
        if (area === 'local') (held[`db_${collection}`] ??= {})[id] = doc;
        else if (area === 'draft') held[`own_draft_${collection}`] = doc;
        else if (area.startsWith('queue:')) (held.pending_writes_v1 ??= []).push(doc);
        else {
            const file = held[`db_own_${area.slice('mine:'.length)}_v1`] ??= { mine: {}, v: 4 };
            (file.mine[collection] ??= {})[id] = doc;
        }
    });

    const real = window.localStorage;
    const store = {};
    for (let i = 0; i < real.length; i += 1) store[real.key(i)] = real.getItem(real.key(i));
    Object.entries(held).forEach(([k, v]) => { store[k] = JSON.stringify(v); });
    const writes = [];
    /** A test may lay a whole local collection: its records are replaced. */
    const replace = (collection, docs) => new Promise((resolve, reject) => {
        const transaction = db.transaction('records', 'readwrite');
        const records = transaction.objectStore('records');
        keys.filter(k => k[0] === 'local' && k[1] === collection && !(k[2] in docs)).forEach(k => records.delete(k));
        Object.entries(docs).forEach(([id, doc]) => records.put({ v: Date.now() * 1000, doc }, ['local', collection, id]));
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
    });
    Object.defineProperties(store, {
        getItem: { value: k => (Object.hasOwn(store, k) ? store[k] : null) },
        setItem: {
            value: (k, v) => {
                store[k] = String(v);
                if (k.startsWith('db_')) writes.push(replace(k.slice(3), JSON.parse(v)));
                else real.setItem(k, v);
            },
        },
        key: { value: i => Object.keys(store)[i] ?? null },
        length: { get: () => Object.keys(store).length },
        done: { value: async () => { await Promise.all(writes); db?.close(); } },
    });
    return store;
}

/** `page.evaluate(fn, arg)`, with `localStorage` inside `fn` standing for all of the above. */
export function inStore(page, fn, arg) {
    return page.evaluate(`(async () => {
        const localStorage = await (${openStorage})();
        const out = await (${fn})(${arg === undefined ? '' : JSON.stringify(arg)});
        await localStorage.done();
        return out;
    })()`);
}

/** Every record with its version: a write, also of the same content, changes one. */
export function versions(page) {
    return page.evaluate(async () => {
        const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
        const name = (await indexedDB.databases()).map(d => d.name).find(n => n.startsWith('draftboard_'));
        const db = await request(indexedDB.open(name));
        const store = db.transaction('records').objectStore('records');
        const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
        db.close();
        return Object.fromEntries(keys.map((key, i) => [key.join(' '), values[i].v]));
    });
}
