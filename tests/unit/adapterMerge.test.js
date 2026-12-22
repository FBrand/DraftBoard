import { describe, it, expect, beforeEach } from 'vitest';
import { localAdapter } from '../../src/data/localAdapter';
import { createMemoryAdapter } from '../../src/data/memoryAdapter';

/** A merge changes the fields it names, on every path through every adapter. */
beforeEach(() => localStorage.clear());

const adapters = { local: () => localAdapter, memory: () => createMemoryAdapter() };

describe.each(Object.keys(adapters))('the %s adapter', (name) => {
    it('keeps the rest of a document through commit and commitMany', async () => {
        const adapter = adapters[name]();
        await adapter.set('boards', 'b1', { l: 'Consensus', g: 'consensus' });
        await adapter.commit('boards', [{ id: 'b1', doc: { u: 1 }, merge: true }]);
        await adapter.commitMany([{ path: 'boards', id: 'b1', doc: { r: 2 }, merge: true }]);
        expect((await adapter.load('boards')).b1).toEqual({ l: 'Consensus', g: 'consensus', u: 1, r: 2 });
    });

    it('keeps both of two writes issued together', async () => {
        const adapter = adapters[name]();
        await Promise.all([
            adapter.commit('players', [{ id: 'p1', doc: { n: 'One' } }]),
            adapter.commit('players', [{ id: 'p2', doc: { n: 'Two' } }]),
        ]);
        expect(Object.keys(await adapter.load('players')).sort()).toEqual(['p1', 'p2']);
    });
});
