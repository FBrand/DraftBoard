import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { createRepository } from '../../src/data/repository';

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
    const held = key => JSON.parse(localStorage.getItem(key) ?? 'null');

    it('writes this person\x27s own work', async () => {
        const repo = createRepository(createLayeredAdapter(shared(async () => {}), { canWrite: () => false }));
        repo.commit('players', [{ id: 'p1', doc: { n: 'Mine' }, merge: true }]);
        hidden.forEach(fn => fn());

        expect(held('db_own_away_v1')?.mine.players.p1).toEqual({ n: 'Mine' });
    });

    it('writes the queue of what is not yet acknowledged', async () => {
        const repo = createRepository(createLayeredAdapter(shared(() => new Promise(() => {})), { canWrite: () => true }));
        repo.commit('players', [{ id: 'p1', doc: { n: 'Sent' }, merge: true }]);
        hidden.forEach(fn => fn());

        expect(held('pending_writes_v1')?.map(w => w.id)).toContain('p1');
    });
});
