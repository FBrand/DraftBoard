/**
 * The published data out of a backup file, standing in for the store's.
 *
 * Either the store or the file, for the whole data set, decided once at start:
 * the store whenever it answers and holds a season, the file when it does not or
 * when the person chose it. A person's own work lies over either. While the file
 * is shown nobody publishes: an edit would be made on old data.
 */
import { device as browser } from './device';

const FLAG = 'restored_v1';
const AREA = 'restored';

const flag = () => {
    try { return JSON.parse(localStorage.getItem(FLAG)); } catch { return null; }
};
let shown = null;   // {at, chosen, live}

/** What stands in for the store, or null. `live`: the store has since answered again. */
export const showingFile = () => shown;

/** Keeps a file's published documents, by path, to stand in from the next start on. False: not stored. */
export async function keepFileData(data, { at, chosen }, device = browser) {
    const puts = Object.entries(data).flatMap(([path, docs]) => Object.entries(docs)
        .map(([id, doc]) => ({ key: [AREA, path, id], doc })));
    const kept = new Set(puts.map(p => JSON.stringify(p.key)));
    // In one write: a reload in between must not find the old flag over an emptied area.
    await device.write([...device.records(AREA).filter(({ key }) => !kept.has(JSON.stringify(key))).map(({ key }) => ({ key, gone: true })), ...puts]);
    if (device.problem()) return false;
    localStorage.setItem(FLAG, JSON.stringify({ at, chosen }));
    return true;
}

export async function backToLive(device = browser) {
    shown = null;
    localStorage.removeItem(FLAG);
    await device.write(device.records(AREA).map(({ key }) => ({ key, gone: true })));
}

/** Whether the store answers and holds a season. */
export async function answers(remote) {
    try {
        const seen = await remote.load('seasons');
        // What is published, not a person's own season laid over it.
        const seasons = remote.published ? remote.published('seasons') : seen;
        return !remote.readFailed?.('seasons') && Object.keys(seasons ?? {}).length > 0;
    } catch {
        return false;
    }
}

/** `remote`, or the file's data in its place. */
export function restorable(remote, { device = browser } = {}) {
    let docs = null;    // path -> {id: doc}
    const scopes = new Map();
    const filed = (path) => {
        const all = docs.get(path) ?? {};
        const scope = scopes.get(path);
        if (!scope) return { ...all };
        const [field, value] = scope;
        return Object.fromEntries(Object.entries(all).filter(([, doc]) => doc[field]?.includes(value)));
    };

    const adapter = {
        ...remote,
        async start() {
            await remote.start?.();
            const kept = flag();
            if (!kept) return;
            if (!kept.chosen && await answers(remote)) return;
            docs = new Map();
            device.records(AREA).forEach(({ key: [, path, id], doc }) => {
                if (!docs.has(path)) docs.set(path, {});
                docs.get(path)[id] = doc;
            });
            shown = { ...kept, live: false };
            answers(remote).then((live) => { if (live) shown = { ...shown, live: true }; });
        },
        load: path => (docs ? Promise.resolve(filed(path)) : remote.load(path)),
        readFailed: path => (docs ? false : remote.readFailed?.(path) ?? false),
        scope(path, field, value) {
            if (field) scopes.set(path, [field, value]);
            else scopes.delete(path);
            remote.scope?.(path, field, value);
        },
    };
    if (remote.watch) {
        adapter.watch = (path, onChange, onError) => {
            if (!docs) return remote.watch(path, onChange, onError);
            let stopped = false;
            Promise.resolve().then(() => { if (!stopped) onChange(filed(path)); });
            return () => { stopped = true; };
        };
    }
    return adapter;
}
