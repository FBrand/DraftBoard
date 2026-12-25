import { describe, it, expect } from 'vitest';
import { reconcileDraft } from '../../src/utils/draftReconcile';
import { createPlayer, merge } from '../../src/utils/playerRegistry';

/** A draft of one's own is kept in the browser with the ids it was made with. */
describe('a pick made before two records were merged', () => {
    it('is still the kept player\'s, on the board and in the list', async () => {
        const kept = createPlayer({ name: 'Rob Merged', position: 'QB', school: 'Iowa' });
        const folded = createPlayer({ name: 'Rob Merged', position: 'QB', school: 'Ohio' });
        await merge(kept, folded);

        const pool = [{ id: kept, name: 'Rob Merged', position: 'QB', school: 'Iowa' }];
        const saved = [{ playerId: folded, name: 'Rob Merged', position: 'QB', pickNumber: 3, team: 'KC', draftedByUs: true, drafted: true }];
        const { players, draftedPlayers } = reconcileDraft(pool, saved);

        expect(draftedPlayers).toHaveLength(1);
        expect(players[0], 'his card is still up for grabs').toMatchObject({ drafted: true, pickNumber: 3 });
    });
});
