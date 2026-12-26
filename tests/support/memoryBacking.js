/** The browser database, for tests that run without one. What a page left is here for the next. */
// Outlives vi.resetModules(), as a browser's database outlives a page.
export const disk = (globalThis.__disk ??= { data: new Map(), fails: false, hangs: false });
const at = key => JSON.stringify(key);

// One object too: the device holds on to the one it was made with.
export const memoryBacking = (globalThis.__backing ??= {
    async readAll() { return [...disk.data.values()].map(r => structuredClone(r)); },
    async read(key) { return disk.data.get(at(key)); },
    async write(changes) {
        if (disk.hangs) await new Promise(() => {});
        if (disk.fails) throw new Error('quota');
        changes.forEach(({ key, v, doc, gone, ifV }) => {
            if (!gone) disk.data.set(at(key), { key, v, doc: structuredClone(doc) });
            else if (ifV == null || disk.data.get(at(key))?.v === ifV) disk.data.delete(at(key));
        });
    },
});

export function emptyDisk() {
    disk.data.clear();
    disk.fails = false;
    disk.hangs = false;
}

const inArea = prefix => [...disk.data.values()].filter(r => r.key[0].startsWith(prefix));

/** The writes a page has put down as unsent, once the store has them. */
export async function queued(device) {
    await device.settled();
    return inArea('queue:').map(r => r.doc);
}

/** What is kept of this person's own over the backend of that name. */
export async function ownWork(device, name) {
    await device.settled();
    const out = {};
    inArea(`mine:${name}`).forEach(({ key: [, collection, id], doc }) => { (out[collection] ??= {})[id] = doc; });
    return out;
}

/** As an earlier page left them. */
export function leaveQueued(adapterName, writes) {
    writes.forEach((doc) => {
        const key = [`queue:${adapterName}`, doc.collection, doc.id];
        disk.data.set(at(key), { key, v: 1, doc });
    });
}

export function leaveOwn(adapterName, work) {
    Object.entries(work).forEach(([collection, docs]) => Object.entries(docs).forEach(([id, doc]) => {
        const key = [`mine:${adapterName}`, collection, id];
        disk.data.set(at(key), { key, v: 1, doc });
    }));
}
