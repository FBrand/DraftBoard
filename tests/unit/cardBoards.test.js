import { describe, it, expect } from 'vitest';
import { cardBoards } from '../../src/utils/cardBoards';

/** "Player card cycles through 6 boards": a new season's player has only that season's. */
const boards = [
    { id: 'c27', seasonId: 's27' }, { id: 'me27', seasonId: 's27' },
    { id: 'c26', seasonId: 's26' }, { id: 'dan26', seasonId: 's26' },
];
const states = {
    c26: { entries: [{ playerId: 'old', round: 1 }] },
    dan26: { entries: [{ playerId: 'old', tag: 'like' }] },
};
const ids = (player, season = 's27') => cardBoards(boards, states, player, season).map(b => b.id);

describe('the boards on a player card', () => {
    it('are this season\x27s for a new player', () => {
        expect(ids('new')).toEqual(['c27', 'me27']);
    });

    it('add an older one that gave him a round, not one that only tagged him', () => {
        expect(ids('old')).toEqual(['c27', 'me27', 'c26']);
    });

    it('are the looked-at season\x27s when that is an older one', () => {
        expect(ids('new', 's26')).toEqual(['c26', 'dan26']);
    });
});
