import { describe, it, expect, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { createPlayer, findCandidates, findIdentical, openRegistry, byId } from '../../src/utils/playerRegistry';
import { indexOfPlayer } from '../../src/utils/nameMatcher';

let receiver, corner, other;
beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await openRegistry();
    receiver = createPlayer({ name: 'Mike Williams', position: 'WR', school: 'Clemson' });
    corner = createPlayer({ name: 'Mike Williams', position: 'CB', school: 'Ohio State' });
    other = createPlayer({ name: 'Jon Smith', position: 'CB', school: 'Ohio State' });
});

describe('the add-player form', () => {
    it('lists whoever matches more of name, position and school first', () => {
        const found = findCandidates({ name: 'Mike Williams', position: 'CB', school: 'Ohio' });
        expect(found.map(p => p.id)).toEqual([corner, receiver, other]);
    });

    it('offers nobody for a position alone', () => {
        expect(findCandidates({ name: '', position: 'CB', school: '' })).toEqual([]);
    });

    it('makes a new player whoever else has the name', () => {
        const third = createPlayer({ name: 'Mike Williams', position: 'TE' });
        expect([receiver, corner]).not.toContain(third);
        expect(byId(third).position).toBe('TE');
    });

    it('knows when two could not be told apart', () => {
        expect(findIdentical({ name: 'mike williams', position: 'WR.Z', school: '' })?.id).toBe(receiver);
        expect(findIdentical({ name: 'Mike Williams', position: 'QB' })).toBeNull();
    });

    it('never takes another man of the same name for the one meant', () => {
        const pool = [{ id: receiver, name: 'Mike Williams', position: 'WR' }];
        expect(indexOfPlayer({ id: corner, name: 'Mike Williams' }, pool)).toBe(-1);
        expect(indexOfPlayer({ id: receiver, name: 'Mike Williams' }, pool)).toBe(0);
    });
});
