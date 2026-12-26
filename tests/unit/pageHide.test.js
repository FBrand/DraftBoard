import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { createRepository } from '../../src/data/repository';
import { disk } from '../support/memoryBacking';

/** A rollover, a merge and a rollback reload at once; what waits a timer must be written then. */
describe('the page goes away with work waiting to be saved', () => {
    let hidden;
    beforeEach(() => {
        globalThis.resetStorage();
        hidden = [];
        globalThis.addEventListener = vi.fn((type, fn) => { if (type === 'pagehide') hidden.push(fn); });
    });

    const shared = (commit) => ({
        name: 'away', load: async () => ({}), set: async () => {}, remove: async () => {}, commit, commitMany: async () => {},
    });
    /** The page leaves before the database has confirmed; the next one comes. */
    async function leftAt(adapter, canWrite) {
        const open = () => createRepository(createLayeredAdapter(adapter, { canWrite: () => canWrite }));
        const repo = open();
        disk.hangs = true;
        repo.commit('players', [{ id: 'p1', doc: { n: 'Mine' }, merge: true }]);
        hidden.forEach(fn => fn());
        disk.hangs = false;
        const next = open();
        await next.start();
        return next;
    }

    it('keeps this person\x27s own work', async () => {
        const next = await leftAt(shared(async () => {}), false);
        await next.ready('players');
        expect(next.get('players', 'p1')).toEqual({ n: 'Mine' });
    });

    it('keeps the queue of what is not yet acknowledged', async () => {
        const next = await leftAt(shared(() => new Promise(() => {})), true);
        expect(next.syncState().pending).toBe(1);
    });
});
