import { describe, it, expect, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { backupFile } from '../../src/utils/backupFile';
import { disk } from '../support/memoryBacking';

const left = (area, id, v, doc) => {
    const key = [area, 'boards', id];
    disk.data.set(JSON.stringify(key), { key, v, doc });
};
const areas = () => [...disk.data.values()].filter(r => r.key[1] === 'boards').map(r => r.key[0]);

describe('areas once named after a backend', () => {
    beforeEach(() => globalThis.resetStorage());

    it('are taken up at start, so a file holds their work', async () => {
        left('mine:firebase', 'b_1', 5, { l: 'Left' });
        await repository.start();
        expect(JSON.parse(await backupFile()).own.boards).toEqual({ b_1: { l: 'Left' } });
        await device.settled();
        expect(areas()).toEqual(['mine']);
    });

    it('give way to a newer record and replace an older one', async () => {
        left('mine', 'newer', 10, { l: 'Now' });
        left('mine:firebase', 'newer', 5, { l: 'Before' });
        left('mine', 'older', 5, { l: 'Before' });
        left('mine:csv', 'older', 10, { l: 'Now' });
        await repository.start();
        expect(device.collection('mine', 'boards')).toEqual({ newer: { l: 'Now' }, older: { l: 'Now' } });
        await device.settled();
        expect(areas()).toEqual(['mine', 'mine']);
    });
});
