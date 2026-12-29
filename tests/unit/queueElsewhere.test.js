import { describe, it, expect, beforeEach } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { device } from '../../src/data/device';

/** A store that cannot be reached, then can. */
function flakyAdapter() {
    const sent = [];
    let up = false;
    return {
        sent,
        comeBack() { up = true; },
        async load() { return {}; },
        set(c, id, doc) {
            if (!up) return Promise.reject(new Error('unreachable'));
            sent.push([c, id, doc]);
            return Promise.resolve();
        },
    };
}

const waiting = async () => {
    const adapter = flakyAdapter();
    const repo = createRepository(adapter);
    await repo.set('boards', 'b1', { n: 'Mine' });
    adapter.comeBack();
    return { adapter, repo };
};

describe('a waiting write another tab has dealt with', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('is sent where its record is as this page left it', async () => {
        const { adapter, repo } = await waiting();
        await repo.retryNow();
        expect(adapter.sent).toEqual([['boards', 'b1', { n: 'Mine' }]]);
    });

    it.each([
        ['sent it', [{ key: ['queue', 'boards', 'b1'], gone: true }]],
        ['written over it', [{ key: ['queue', 'boards', 'b1'], doc: { collection: 'boards', id: 'b1', doc: { n: 'Newer' } } }]],
    ])('is not sent where that tab has %s', async (_, change) => {
        const { adapter, repo } = await waiting();
        await device.write(change);
        await repo.retryNow();
        expect(adapter.sent).toEqual([]);
        expect(repo.isQueued('boards', 'b1')).toBe(false);
    });
});
