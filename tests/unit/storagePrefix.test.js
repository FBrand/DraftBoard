import { describe, it, expect, beforeEach } from 'vitest';
import { prefixed, adopt } from '../../src/data/storagePrefix';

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

    it('brings over what only an earlier shared build could have written', () => {
        localStorage.setItem('db_own_firebase_v1', 'mine');
        localStorage.setItem('db_players', 'not mine');
        adopt(localStorage, 'fb:');

        expect(localStorage.getItem('fb:db_own_firebase_v1')).toBe('mine');
        expect(localStorage.getItem('db_own_firebase_v1')).toBeNull();
        expect(localStorage.getItem('db_players')).toBe('not mine');
    });
});
