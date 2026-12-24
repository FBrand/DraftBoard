import { describe, it, expect, beforeEach } from 'vitest';
import { readStored, onDamaged } from '../../src/utils/readStored';
import { localAdapter } from '../../src/data/localAdapter';

beforeEach(() => { globalThis.resetStorage(); });

describe('stored text that will not parse', () => {
    it('survives the next save, and is reported', async () => {
        localStorage.setItem('db_players', '{"p1":{"n":"Half a rec');
        const heard = [];
        const stop = onDamaged(key => heard.push(key));

        await localAdapter.set('players', 'p2', { n: 'New' });

        expect(localStorage.getItem('damaged_db_players')).toBe('{"p1":{"n":"Half a rec');
        expect(heard).toEqual(['db_players']);
        stop();
    });

    it('is not confused with nothing there', () => {
        expect(readStored('db_never_written')).toBeNull();
        expect(localStorage.getItem('damaged_db_never_written')).toBeNull();
    });
});
