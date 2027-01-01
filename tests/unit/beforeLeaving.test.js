import { describe, it, expect, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { unsentBeforeLeaving } from '../../src/utils/sync';

/** What signing out asks about: the person's changes, those only on their way given a moment to land. */
let writes, tell;
const way = id => ({ collection: 'boards', id, on: 'way' });
const waiting = id => ({ collection: 'boards', id, on: 'waiting' });
const refused = id => ({ collection: 'boards', id, on: 'refused', refused: true });

const asked = async (first) => {
    vi.useFakeTimers();
    writes = first;
    vi.spyOn(repository, 'unsent').mockImplementation(() => writes.map(({ on: _on, ...w }) => w));
    vi.spyOn(repository, 'isQueued').mockImplementation((c, id) => writes.some(w => w.collection === c && w.id === id && w.on === 'waiting'));
    const stop = vi.fn();
    vi.spyOn(repository, 'onSyncChange').mockImplementation((fn) => { tell = (next) => { writes = next; fn({}); }; fn({}); return stop; });
    const said = vi.fn();
    const done = unsentBeforeLeaving().then(said);
    await vi.advanceTimersByTimeAsync(0);
    return { said, done, stop };
};
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('signing out', () => {
    it('asks nothing where nothing is open', async () => {
        const { said } = await asked([]);
        expect(said).toHaveBeenCalledWith(0);
    });

    it('waits for a write on its way, and asks nothing once it has landed', async () => {
        const { said, stop } = await asked([way('a')]);
        await vi.advanceTimersByTimeAsync(1000);
        expect(said).not.toHaveBeenCalled();
        tell([]);
        await vi.advanceTimersByTimeAsync(0);
        expect(said).toHaveBeenCalledWith(0);
        expect(stop).toHaveBeenCalled();
    });

    it('asks after three seconds where it has not landed', async () => {
        const { said } = await asked([way('a'), way('b')]);
        await vi.advanceTimersByTimeAsync(2999);
        expect(said).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(said).toHaveBeenCalledWith(2);
    });

    it.each([['waiting', [waiting('a')], 1], ['refused', [refused('a'), refused('b')], 2]])('asks at once about a change that is %s', async (_, first, count) => {
        const { said } = await asked(first);
        expect(said).toHaveBeenCalledWith(count);
    });

    it('asks as soon as the write on its way is refused', async () => {
        const { said } = await asked([way('a')]);
        tell([refused('a')]);
        await vi.advanceTimersByTimeAsync(0);
        expect(said).toHaveBeenCalledWith(1);
    });

});
