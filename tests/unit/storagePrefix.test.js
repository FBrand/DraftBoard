import { describe, it, expect, beforeEach } from 'vitest';
import { prefixed } from '../../src/data/storagePrefix';

beforeEach(() => localStorage.clear());

describe('the shared build\'s own storage', () => {
    it('neither sees nor clears what the other builds keep', () => {
        localStorage.setItem('db_players', 'the local build\'s');
        const mine = prefixed(localStorage, 'fb:');
        mine.setItem('db_players', 'the shared build\'s');

        expect(mine.length).toBe(1);
        expect(mine.key(0)).toBe('db_players');
        mine.clear();

        expect(localStorage.getItem('db_players')).toBe('the local build\'s');
        expect(mine.getItem('db_players')).toBeNull();
    });
});
