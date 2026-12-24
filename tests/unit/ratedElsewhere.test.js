import { describe, it, expect } from 'vitest';
import { ratedElsewhere } from '../../src/utils/ratedElsewhere';

const board = (...entries) => ({ entries });

describe('players somebody else has rated and you have not', () => {
    const boards = {
        mine: board({ playerId: 'both', round: 1 }, { playerId: 'tagged', round: null, tag: 'like' }, { playerId: 'listed', round: null }),
        theirs: board({ playerId: 'both', round: 2 }, { playerId: 'tagged', round: 3 }, { playerId: 'listed', round: 4 },
            { playerId: 'flagged', tag: 'avoid' }, { playerId: 'nobody', round: null }),
    };

    it('counts a place or a tag, and a bare entry on neither side', () => {
        expect([...ratedElsewhere(boards, 'mine', ['mine', 'theirs'])].sort()).toEqual(['flagged', 'listed']);
    });

    it('looks only at the boards it is given', () => {
        expect(ratedElsewhere(boards, 'mine', ['mine']).size).toBe(0);
    });
});
