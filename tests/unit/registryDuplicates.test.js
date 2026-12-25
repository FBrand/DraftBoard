import { describe, it, expect } from 'vitest';
import { buildNameIndex, findMatchingIndex } from '../../src/utils/nameMatcher';

/**
 * One man, one record — across vocabularies: a position that declares nothing
 * is not evidence of a different man, and two that differ still are.
 */
describe('a position that declares nothing', () => {
    it('does not tell two players apart', () => {
        // URA is this app's "Unranked Placeholder", written by the live sync
        // for a player the board has never heard of, and carried in the shipped
        // picks file. It says the position is UNKNOWN — the opposite of
        // evidence — and was being read as a difference.
        const index = buildNameIndex([{ name: 'Enrique Cruz Jr', position: 'OT', school: 'Kansas' }]);

        expect(findMatchingIndex('Enrique Cruz Jr', index, { position: 'URA' })).toBe(0);
    });

    it('still tells two genuinely different positions apart', () => {
        // The guard must not become "never discriminate": two men really do
        // share a name in one draft class.
        const index = buildNameIndex([
            { name: 'Mike Williams', position: 'WR', school: 'Clemson' },
            { name: 'Mike Williams', position: 'DT', school: 'LSU' },
        ]);

        expect(findMatchingIndex('Mike Williams', index, { position: 'DT' })).toBe(1);
        expect(findMatchingIndex('Mike Williams', index, { position: 'WR' })).toBe(0);
    });
});
