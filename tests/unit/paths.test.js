import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { createMemoryAdapter } from '../../src/data/memoryAdapter';
import { device } from '../../src/data/device';
import { memoryBacking } from '../support/memoryBacking';

/**
 * Slash-separated collection paths.
 *
 * `boards/b1/entries` is how Firestore spells "this board's entries", and it
 * is what makes a rule about them writable in one line rather than a filter
 * over a shared collection. The question was whether the repository could
 * carry such a path at all, or whether it was a change to the interface.
 *
 * It carries it: the local adapter already folds the separators into its key.
 * That is worth a test rather than a comment, because it is load-bearing for
 * the backend swap and entirely invisible from the call sites.
 */
beforeEach(() => { globalThis.resetStorage(); });

/** Through the Storage interface, not Object.keys — see localAdapter. */
const storageKeys = () => {
    const out = [];
    for (let i = 0; i < localStorage.length; i += 1) out.push(localStorage.key(i));
    return out;
};

describe('a path with slashes in it', () => {
    it('is a usable collection', async () => {
        const repo = createRepository(createMemoryAdapter());
        await repo.set('boards/b1/entries', 'p_mendoza', { id: 'p_mendoza', name: 'Fernando Mendoza' });
        await repo.ready('boards/b1/entries');

        expect(repo.get('boards/b1/entries', 'p_mendoza').name).toBe('Fernando Mendoza');
    });

    it('keeps two boards in separate collections, not one filtered list', async () => {
        const repo = createRepository(createMemoryAdapter());
        await repo.set('boards/b1/entries', 'p1', { id: 'p1', name: 'One' });
        await repo.set('boards/b2/entries', 'p2', { id: 'p2', name: 'Two' });
        await Promise.all([repo.ready('boards/b1/entries'), repo.ready('boards/b2/entries')]);

        expect(repo.all('boards/b1/entries').map(d => d.name)).toEqual(['One']);
        expect(repo.all('boards/b2/entries').map(d => d.name)).toEqual(['Two']);
    });

    it('keeps a document and the collections under it apart', async () => {
        // A season is BOTH a document in `seasons` and the parent of
        // seasons/{id}/charts. Separate keys, so neither can overwrite the
        // other.
        const repo = createRepository(createMemoryAdapter());
        await repo.set('seasons', 's_1', { year: 2026 });
        await repo.set('seasons/s_1/charts/rosterState/rows', 'qb', { slots: ['Mahomes'] });
        await Promise.all([
            repo.ready('seasons'),
            repo.ready('seasons/s_1/charts/rosterState/rows'),
        ]);

        expect(repo.get('seasons', 's_1').year).toBe(2026);
        expect(repo.get('seasons/s_1/charts/rosterState/rows', 'qb').slots).toEqual(['Mahomes']);
    });


});
