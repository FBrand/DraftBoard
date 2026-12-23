import { describe, it, expect } from 'vitest';
import { latestDraftPick, lastDraftPick } from '../../src/utils/draftPhase';

describe('the pick undo takes back', () => {
    it('is the highest number, not the last in the list', () => {
        expect(latestDraftPick([{ pickNumber: 3 }, { pickNumber: '12' }, { pickNumber: 7 }]).pickNumber).toBe('12');
    });
    it('is never an undrafted signing', () => {
        const signings = [{ pickNumber: 'UDFA' }, { pickNumber: lastDraftPick() + 1 }];
        expect(latestDraftPick([{ pickNumber: 2 }, ...signings]).pickNumber).toBe(2);
        expect(latestDraftPick(signings)).toBeNull();
    });
});
