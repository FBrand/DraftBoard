import { describe, it, expect, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { createPlayer, openRegistry, byId } from '../../src/utils/playerRegistry';
import { indexOfPlayer } from '../../src/utils/nameMatcher';

let receiver, corner;
beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await openRegistry();
    receiver = createPlayer({ name: 'Mike Williams', position: 'WR', school: 'Clemson' });
    corner = createPlayer({ name: 'Mike Williams', position: 'CB', school: 'Ohio State' });
});

describe('the add-player form', () => {
    it('makes a new player whoever else has the name', () => {
        const third = createPlayer({ name: 'Mike Williams', position: 'TE' });
        expect([receiver, corner]).not.toContain(third);
        expect(byId(third).position).toBe('TE');
    });

    it('never takes another man of the same name for the one meant', () => {
        const pool = [{ id: receiver, name: 'Mike Williams', position: 'WR' }];
        expect(indexOfPlayer({ id: corner, name: 'Mike Williams' }, pool)).toBe(-1);
        expect(indexOfPlayer({ id: receiver, name: 'Mike Williams' }, pool)).toBe(0);
    });
});
