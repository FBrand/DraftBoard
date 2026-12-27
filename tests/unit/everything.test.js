import { describe, it, expect, beforeEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { readEverything } from '../../src/data/everything';

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    const put = (path, id, doc) => repository.set(path, id, doc);
    await put('seasons', 's_1', { y: 2026 });
    await put('players', 'p_1', { n: 'One' });
    await put('boards', 'b_1', { l: 'Consensus' });
    await put('boards/b_1/entries', 'p_1', { r: 1 });
    await put('seasons/s_1/charts/rosterState/scopes/official/rows', 'QB', { l: 'QB' });
    await put('evaluations/p_1/remarks', 'a_1', { s: ['x'] });
    repository.invalidate();
});

describe('everything, for a backup', () => {
    it('is each collection by its path, down to remarks and charts', async () => {
        const { data, missing } = await readEverything();
        expect(Object.keys(data).sort()).toEqual([
            'boards', 'boards/b_1/entries', 'evaluations/p_1/remarks', 'players', 'seasons',
            'seasons/s_1/charts/rosterState/scopes/official/rows',
        ]);
        expect(data['boards/b_1/entries'].p_1).toEqual({ r: 1 });
        expect(missing).toEqual([]);
    });

    it('names what could not be read', async () => {
        const failed = vi.spyOn(repository.adapter, 'load').mockImplementation(async () => ({}));
        repository.adapter.readFailed = path => path === 'boards';
        const { missing } = await readEverything();
        expect(missing).toEqual(['boards']);
        delete repository.adapter.readFailed;
        failed.mockRestore();
    });
});
