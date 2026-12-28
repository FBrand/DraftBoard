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

    it('asks the database for nothing that an earlier call saved', async () => {
        const { copy, data } = await readEverything();
        repository.invalidate();
        const load = vi.spyOn(repository.adapter, 'load');
        const again = await readEverything({ saved: copy });
        expect(load).not.toHaveBeenCalled();
        expect(again.data).toEqual(data);
        load.mockRestore();
    });

    it('reads a board again whose entries changed after the copy', async () => {
        const first = await readEverything();
        await repository.set('boards', 'b_1', { l: 'Consensus', u: Date.now() + 60_000 });
        await repository.set('boards/b_1/entries', 'p_1', { r: 2 });
        repository.invalidate();
        const again = await readEverything({ saved: { ...first.copy, boards: { b_1: { l: 'Consensus', u: Date.now() + 60_000 } } }, at: first.at });
        expect(again.data['boards/b_1/entries'].p_1).toEqual({ r: 2 });
    });

    it('dates a collection by when it was loaded, not by when the file is written', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
        await repository.ready('boards/b_1/entries');
        vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
        const { at } = await readEverything();
        expect(new Date(at['boards/b_1/entries']).toISOString()).toBe('2026-01-01T10:00:00.000Z');
        vi.useRealTimers();
    });

    it('loads a board again that changed since the page loaded it', async () => {
        await repository.ready('boards/b_1/entries');
        const load = vi.spyOn(repository.adapter, 'load');
        await repository.set('boards', 'b_1', { l: 'Consensus', u: Date.now() + 60_000 });
        await readEverything();
        expect(load).toHaveBeenCalledWith('boards/b_1/entries');
        load.mockRestore();
    });

    it('names what could not be read', async () => {
        repository.adapter.readFailed = path => ['boards/b_1/entries', 'players'].includes(path);
        const { missing } = await readEverything();
        expect(missing.sort()).toEqual(['boards/b_1/entries', 'players']);
        delete repository.adapter.readFailed;
    });

    it('names the players where the rest of them could not be loaded', async () => {
        const failed = vi.spyOn(repository, 'unscope').mockRejectedValue(new Error('offline'));
        expect((await readEverything()).missing).toContain('players');
        failed.mockRestore();
    });

    it('keeps what a person laid over the store out of it', async () => {
        repository.adapter.published = path => (path === 'seasons' ? { s_1: { y: 2026 } } : {});
        const { data } = await readEverything();
        expect(data).toEqual({ seasons: { s_1: { y: 2026 } } });
        delete repository.adapter.published;
    });
});
