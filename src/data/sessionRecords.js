/**
 * How a session file names what the store holds.
 *
 * A file uses the names everything had in localStorage, so that files made then
 * import as they are:
 *
 *     db_<collection>      the local build's data
 *     db_own_<name>_v1     this person's own work over a backend
 *     own_draft_<season>   a draft of one's own
 *     pending_writes_v1    writes that have not reached the store
 *
 * The one place outside the adapters that knows what the own work lies over:
 * the names depend on it, nothing the app does.
 */
import { queueRecordId, repository } from './repository';

export const OWN = /^db_own_(.+)_v1$/;
export const DRAFT = /^own_draft_(.+)$/;
export const QUEUE = 'pending_writes_v1';
export const isData = ({ key: [area] }) => /^(local$|draft$|mine:|queue:)/.test(area);

/** Where this person's own work is kept: by the backend it lies over. */
export const ownArea = () => `mine:${backend() ?? repository.adapter.name}`;
export const isExpertNow = () => repository.isExpert();

/** The backend the person's own work lies over. */
const backend = () => /^layered\((.*)\)$/.exec(repository.adapter.name)?.[1];

/** These records under a file's names, each value as text. */
export function held(records) {
    const out = {};
    records.filter(isData).forEach(({ key: [area, collection, id], doc }) => {
        if (area === 'local') (out[`db_${collection}`] ??= {})[id] = doc;
        else if (area === 'draft') out[`own_draft_${collection}`] = doc;
        else if (area.startsWith('queue:')) (out[QUEUE] ??= []).push(doc);
        else {
            const file = out[`db_own_${area.slice('mine:'.length)}_v1`] ??= { mine: {}, v: 4 };
            (file.mine[collection] ??= {})[id] = doc;
        }
    });
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, JSON.stringify(v)]));
}

/** The records a file's entry stands for. */
export function recordsOf(name, value) {
    const own = OWN.exec(name), draft = DRAFT.exec(name);
    if (name === QUEUE) {
        return value.filter(w => w?.collection && w?.id)
            .map(w => ({ key: [`queue:${repository.adapter.name}`, w.collection, queueRecordId(w)], doc: w }));
    }
    if (draft) return [{ key: ['draft', draft[1], ''], doc: value }];
    if (own) {
        // A visitor's work from the other backend is filed as this one's: the two
        // show the same data. An expert takes only what is their own.
        const area = `mine:${(!repository.isExpert() && backend()) || own[1]}`;
        return Object.entries(value.mine ?? {}).flatMap(([collection, docs]) => Object.entries(docs)
            .map(([id, doc]) => ({ key: [area, collection, id], doc })));
    }
    return Object.entries(value).map(([id, doc]) => ({ key: ['local', name.slice('db_'.length), id], doc }));
}

/**
 * A file whose data is never read here would replace what is held with nothing:
 * a local build's whole data over a backend, or own work over a backend on a
 * local build.
 */
export function fromAnotherBuild(data) {
    const names = Object.keys(data);
    const local = names.some(k => k.startsWith('db_') && !OWN.test(k));
    const own = names.some(k => OWN.test(k));
    return backend() ? local && !own : !local && own;
}
