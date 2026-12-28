/** A40: a change that has not reached the store belongs to who made it. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRepository } from '../../src/data/repository';

const fake = () => {
    const stored = {};
    const state = { down: false, denied: false, who: 'a' };
    const apply = (path, id, doc, merge) => {
        if (state.down) throw Object.assign(new Error('offline'), { code: 'unavailable' });
        if (state.denied) throw Object.assign(new Error('no'), { code: 'permission-denied' });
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
            identity: () => state.who,
            isExpert: () => !!state.who,
        },
    };
};
const later = () => vi.advanceTimersByTimeAsync(60_000);
const signIn = (repo, state, who) => { state.who = who; repo.whoChanged?.(); };

beforeEach(() => { globalThis.resetStorage(); vi.useFakeTimers(); });

describe('an unsent change', () => {
    it('is not shown, counted or sent under somebody else, and is there again for its author', async () => {
        const { stored, state, adapter } = fake();
        const repo = createRepository(adapter);
        state.denied = true;
        await repo.set('boards', 'refused', { n: 1 });
        state.denied = false;
        state.down = true;
        await repo.set('boards', 'waiting', { n: 2 });

        signIn(repo, state, 'b');
        expect([repo.syncState().state, repo.refusedWrites()]).toEqual(['saved', []]);
        state.down = false;
        await repo.retryNow();
        await later();
        expect(stored).toEqual({});

        signIn(repo, state, 'a');
        expect(repo.refusedWrites()).toHaveLength(1);
        await later();
        expect(stored['boards/waiting']).toEqual({ n: 2 });
        await repo.retryNow();
        expect(stored['boards/refused']).toEqual({ n: 1 });
    });

    it('lends none of its fields to somebody else\x27s write of the same document', async () => {
        const { stored, state, adapter } = fake();
        const repo = createRepository(adapter);
        state.down = true;
        await repo.commit('players', [{ id: 'p1', doc: { x: 'of a' }, merge: true }]);
        signIn(repo, state, 'b');
        state.down = false;
        await repo.commit('players', [{ id: 'p1', doc: { y: 'of b' }, merge: true }]);
        await later();
        signIn(repo, state, 'a');
        await later();
        expect(stored['players/p1']).toEqual({ y: 'of b' });
    });

    it('goes out after a reload once its author is known again', async () => {
        const { stored, state, adapter } = fake();
        state.down = true;
        await createRepository(adapter).set('boards', 'b1', { n: 1 });
        await later();

        state.down = false;
        state.who = null;
        const reloaded = createRepository(adapter);
        await reloaded.start();
        await later();
        expect(stored).toEqual({});
        signIn(reloaded, state, 'a');
        await later();
        expect(stored['boards/b1']).toEqual({ n: 1 });
    });
});
