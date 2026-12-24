import { describe, it, expect } from 'vitest';
import { latestDraftPick, lastDraftPick, enteredElsewhen } from '../../src/utils/draftPhase';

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

describe('somebody already in the league', () => {
    it('cannot be drafted again in another year', () => {
        expect(enteredElsewhen({ draftYear: 2021, draftPick: 40 }, 2026)).toBe(true);
        expect(enteredElsewhen({ draftYear: 2024, draftRound: 1 }, 2026)).toBe(true);
        expect(enteredElsewhen({ draftYear: 2025, isUdfa: true }, 2026)).toBe(true);
    });
    it('is not somebody picked this year, or only scouted', () => {
        expect(enteredElsewhen({ draftYear: 2026, draftPick: 3 }, 2026)).toBe(false);
        expect(enteredElsewhen({ draftYear: 2027 }, 2026)).toBe(false);
        expect(enteredElsewhen(null, 2026)).toBe(false);
    });
});
