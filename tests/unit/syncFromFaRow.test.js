import { describe, it, expect } from 'vitest';
import { syncFromStages } from '../../src/utils/rosterSync';

const labels = { offense: ['LT', 'LG', 'C', 'RG', 'RT'], defense: ['CB.L', 'CB.R', 'S.S', 'S.F'] };
const chart = (filled) => {
    const rows = side => labels[side].map(label => ({ id: label, label, slots53: 2 }));
    return {
        positionConfig: { offense: rows('offense'), defense: rows('defense') },
        depthChart: Object.fromEntries([...labels.offense, ...labels.defense].map(l => [l, filled[l] ?? []])),
        reserve: [], cuts: [],
    };
};
const full = () => [{ name: 'a' }, { name: 'b' }];

/** Free agency files somebody under a row, not a position. The other row of that position is still his own. */
describe('somebody from free agency whose row is full', () => {
    it.each([['LT', 'RT', 'LG'], ['CB.L', 'CB.R', 'S.S']])('at %s goes to %s, not to %s, when both are free', (from, own) => {
        const { next } = syncFromStages({
            state: chart({ [from]: full() }),
            fa: chart({ [from]: [{ name: 'New Man', playerId: 'p_new' }] }),
        });
        const where = Object.keys(next.depthChart).find(id => next.depthChart[id].some(s => s?.name === 'New Man'));
        expect(where).toBe(own);
    });
});
