import { describe, it, expect, beforeEach } from 'vitest';
import { rowsFor, getLineup, setLineup, defaultLineup, samePosition, DEFAULT_GROUPS } from '../../src/utils/positionTaxonomy';

beforeEach(() => setLineup(defaultLineup(DEFAULT_GROUPS)));

describe('the line-up matrix', () => {
    it('ships with a group ticked for all its spots, and no special teams', () => {
        expect(rowsFor('OL').sort()).toEqual(['C', 'LG', 'LT', 'RG', 'RT']);
        expect(getLineup().K).toBeUndefined();
        expect(rowsFor('K')).toEqual(['K']);
    });

    it('decides where a name may stand, and nothing about who a player is', () => {
        setLineup({ ...getLineup(), EDGE: ['LDE'] });

        expect(rowsFor('EDGE')).toContain('LDE');
        expect(rowsFor('EDGE')).not.toContain('RDE');
        expect(samePosition('RDE', 'EDGE')).toBe(true);
    });

    it('cannot take a special teams spot away', () => {
        setLineup({ ...getLineup(), K: [] });
        expect(rowsFor('K')).toEqual(['K']);
    });

    it('takes a name of your own', () => {
        setLineup({ ...getLineup(), STAR: ['CB.N', 'S.S'] });
        expect(rowsFor('star').sort()).toEqual(['CB.N', 'S.S']);
    });
});
