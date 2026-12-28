/**
 * What the app keeps in the browser, for a test to look at: settings from
 * localStorage, and the data from the browser database under the names it had
 * when it was localStorage (`db_own_<name>_v1`, `own_draft_<season>`,
 * `pending_writes_v1`).
 *
 * On the default build `db_<collection>` is what the app shows: the example
 * folder's documents with this browser's own work over them, and writing one
 * writes own work. The seeder's snapshot holds the same documents as the folder.
 */
import { readFileSync } from 'node:fs';
import { smallFolder } from './smallFolder.js';

let shipped = null;
function example() {
    if (!shipped) {
        const { email2author: _invites, ...rest } = JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections;
        shipped = rest;
    }
    return shipped;
}

/** Runs in the page. */
async function openStorage(files, cast, ports) {
    // As the small folder has it, for a page that reads that one.
    if (sessionStorage.getItem('test_small')) {
        const kept = new Set(cast);
        Object.keys(files).filter(c => c === 'players' || c.startsWith('boards/')).forEach((c) => {
            files[c] = Object.fromEntries(Object.entries(files[c]).filter(([id]) => kept.has(id)));
        });
    }
    const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const name = (await indexedDB.databases()).map(d => d.name).find(n => n.startsWith('draftboard_'));
    const db = name ? await request(indexedDB.open(name)) : null;
    const read = () => db.transaction('records').objectStore('records');
    const [keys, values] = db ? await Promise.all([request(read().getAllKeys()), request(read().getAll())]) : [[], []];
    const held = {};
    // In tests every build is at the top of its address: the port says which this is.
    const build = location.port === ports.shared ? 'firebase' : location.port === ports.csv ? 'csv' : 'default';
    // The default build's tests look at what it shows: the example folder under own work.
    const shown = build === 'default' ? structuredClone(files) : {};
    keys.forEach(([area, collection, id], i) => {
        const doc = values[i].doc;
        if (area === 'mine' && build === 'default') {
            const under = shown[collection]?.[id];
            if (doc === null) delete shown[collection]?.[id];
            // On a board only the fields that differ are kept, a null for one taken away (data/viewerLayer.js).
            else if (under && /^boards\/[^/]+\/entries$/.test(collection)) {
                shown[collection][id] = Object.fromEntries(Object.entries({ ...under, ...doc }).filter(([, v]) => v !== null));
            } else (shown[collection] ??= {})[id] = doc;
        }
        if (area === 'draft') held[`own_draft_${collection}`] = doc;
        else if (area === 'queue') (held.pending_writes_v1 ??= []).push(doc);
        else {
            const file = held[`db_own_${build === 'firebase' ? 'firebase' : 'csv'}_v1`] ??= { mine: {}, v: 4 };
            (file.mine[collection] ??= {})[id] = doc;
        }
    });

    const real = window.localStorage;
    const store = {};
    for (let i = 0; i < real.length; i += 1) store[real.key(i)] = real.getItem(real.key(i));
    Object.entries(shown).forEach(([collection, docs]) => { held[`db_${collection}`] = docs; });
    Object.entries(held).forEach(([k, v]) => { store[k] = JSON.stringify(v); });
    const writes = [];
    /** A test may lay a whole collection: what differs from what is shown becomes own work. */
    const replace = (collection, docs) => new Promise((resolve, reject) => {
        const transaction = db.transaction('records', 'readwrite');
        const records = transaction.objectStore('records');
        const before = shown[collection] ?? {};
        const own = (id, doc) => records.put({ v: Date.now() * 1000, doc }, ['mine', collection, id]);
        Object.entries(docs).forEach(([id, doc]) => { if (JSON.stringify(before[id]) !== JSON.stringify(doc)) own(id, doc); });
        Object.keys(before).filter(id => !(id in docs)).forEach((id) => {
            if (files[collection]?.[id]) own(id, null);
            else records.delete(['mine', collection, id]);
        });
        shown[collection] = docs;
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
    const ports = { shared: String(process.env.SHARED_PORT ?? 4184), csv: String(process.env.CSV_PORT ?? 4185) };
    return page.evaluate(`(async () => {
        const localStorage = await (${openStorage})(${JSON.stringify(example())}, ${JSON.stringify(smallFolder().cast)}, ${JSON.stringify(ports)});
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
