import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { leaveQueued } from '../support/memoryBacking';

/**
 * A queued write must never undo a newer one, and must not be sent by somebody
 * the store does not yet know.
 */
const fake = () => {
    const stored = {};
    const state = { down: false, expert: true, calls: 0 };
    const apply = (path, id, doc, merge) => {
        state.calls += 1;
        if (state.down) throw Object.assign(new Error('offline'), { code: 'unavailable' });
        stored[`${path}/${id}`] = merge ? { ...stored[`${path}/${id}`], ...doc } : doc;
    };
    return {
        stored, state,
        adapter: {
            name: 'fake',
            async load() { return {}; },
            async set(path, id, doc) { apply(path, id, doc); },
            async remove(path, id) { apply(path, id, null); },
            async commit(path, changes) { changes.forEach(c => apply(path, c.id, c.doc, c.merge)); },
            watch: () => () => {},
            isExpert: () => state.expert,
        },
    };
};

beforeEach(() => { globalThis.resetStorage(); vi.useFakeTimers(); });

describe('the retry queue', () => {
    it('does not send an older value over a newer one', async () => {
        const { stored, state, adapter } = fake();
        const repo = createRepository(adapter);
        state.down = true;
        await repo.set('boards', 'b1', { n: 1 });
        state.down = false;
        await repo.set('boards', 'b1', { n: 2 });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(stored['boards/b1']).toEqual({ n: 2 });
        expect(repo.syncState().state).toBe('saved');
    });

    it('does not send a waiting value after a newer one written while the retry looks it up', async () => {
        const { stored, state, adapter } = fake();
        const repo = createRepository(adapter);
        state.down = true;
        await repo.set('boards', 'b1', { n: 'older' });
        state.down = false;
        const retried = repo.retryNow();
        await repo.set('boards', 'b1', { n: 'newer' });
        await retried;
        await vi.advanceTimersByTimeAsync(60_000);
        expect(stored['boards/b1']).toEqual({ n: 'newer' });
    });

    it('keeps the other fields of a waiting write under a newer patch', async () => {
        const { stored, state, adapter } = fake();
        const repo = createRepository(adapter);
        state.down = true;
        await repo.set('players', 'p1', { n: 'Old', s: 'Miami' });
        state.down = false;
        await repo.commit('players', [{ id: 'p1', doc: { n: 'New' }, merge: true }]);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(stored['players/p1']).toEqual({ n: 'New', s: 'Miami' });
    });

    it('waits for the session rather than filing a retry as private', async () => {
        const { stored, state, adapter } = fake();
        leaveQueued(adapter.name, [{ collection: 'boards', id: 'b1', doc: { n: 1 }, op: 'set' }]);
        state.expert = false;
        const repo = createRepository(adapter);
        await repo.start();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(state.calls).toBe(0);
        expect(repo.syncState()).toMatchObject({ state: 'retrying', pending: 1 });

        state.expert = true;
        await vi.advanceTimersByTimeAsync(5_000);
        expect(stored['boards/b1']).toEqual({ n: 1 });
        expect(repo.syncState().state).toBe('saved');
    });
});
