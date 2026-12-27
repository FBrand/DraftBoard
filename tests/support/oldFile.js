/** A session file of the first layout, as the app wrote it until version 2. */
import { device } from '../../src/data/device';
import { repository } from '../../src/data/repository';
import { isData } from '../../src/data/sessionRecords';
import { ownedKeys } from '../../src/utils/appStorage';

/** The store's records under the names they had in localStorage, each value as text. */
function held(records) {
    const out = {};
    records.filter(isData).forEach(({ key: [area, collection, id], doc }) => {
        if (area === 'draft') out[`own_draft_${collection}`] = doc;
        else if (area === 'queue') (out.pending_writes_v1 ??= []).push(doc);
        else (((out.db_own_memory_v1 ??= { mine: {}, v: 4 }).mine)[collection] ??= {})[id] = doc;
    });
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, JSON.stringify(v)]));
}

export function oldFile() {
    const data = held(device.records());
    ownedKeys().forEach((k) => { data[k] = localStorage.getItem(k); });
    return JSON.stringify({
        format: 'draftboard-session', version: 1, exportedAt: new Date().toISOString(),
        owner: { id: repository.identity(), expert: repository.isExpert() }, data,
    }, null, 2);
}
