import { describe, it, expect } from 'vitest';
import { specialistSpot, formRows } from '../../src/utils/rosterState';
import { syncFromStages } from '../../src/utils/rosterSync';

const chart = () => ({ positionConfig: { offense: [], defense: [] }, depthChart: { P: [], K: [], LS: [] }, reserve: [], cuts: [] });
const pick = (name, position) => ({ name, position, playerId: `p_${name}`, draftedByUs: true, pickNumber: 200 });

describe('the kicker, punter and long snapper spots', () => {
    it('are meant by their positions and offered in the forms', () => {
        expect(['k', 'PK', 'P', 'pt', 'LS', 'CB'].map(specialistSpot)).toEqual(['K', 'K', 'P', 'P', 'LS', null]);
        expect(formRows({ offense: [], defense: [] }).map(r => r.label)).toEqual(['P', 'K', 'LS']);
    });

    it('take a drafted specialist when free, and keep their man otherwise', () => {
        const { next, rowFull } = syncFromStages({ state: chart(), draftedPlayers: [pick('First', 'K'), pick('Second', 'PK')] });
        expect(next.depthChart.K).toHaveLength(1);
        expect(next.depthChart.K[0].name).toBe('First');
        // The second has his spot taken: to cuts (the user, 25 Dec).
        expect(next.cuts.map(c => c.name)).toEqual(['Second']);
        expect(rowFull).toBe(0);
    });
});
