/**
 * How a session file of the first layout names what the store holds: the names
 * everything had in localStorage.
 *
 *     db_own_<anything>_v1   this person's own work
 *     own_draft_<season>     a draft of one's own
 *     pending_writes_v1      writes that have not reached the store
 */
import { queueRecordId, repository } from './repository';

export const OWN = /^db_own_(.+)_v1$/;
export const DRAFT = /^own_draft_(.+)$/;
export const QUEUE = 'pending_writes_v1';
export const isData = ({ key: [area] }) => ['draft', 'mine', 'queue'].includes(area);
export const isExpertNow = () => repository.isExpert();

/** The records a file's entry stands for. */
export function recordsOf(name, value) {
    const draft = DRAFT.exec(name);
    if (name === QUEUE) {
        return value.filter(w => w?.collection && w?.id)
            .map(w => ({ key: ['queue', w.collection, queueRecordId(w)], doc: w }));
    }
    if (draft) return [{ key: ['draft', draft[1], ''], doc: value }];
    if (OWN.test(name)) {
        return Object.entries(value.mine ?? {}).flatMap(([collection, docs]) => Object.entries(docs)
            .map(([id, doc]) => ({ key: ['mine', collection, id], doc })));
    }
    return [];
}
