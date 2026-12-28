import { describe, it, expect, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { addRemarks, remarksFor, myVoice, openEvaluations } from '../../src/utils/evaluations';
import { exportBoardCSV } from '../../src/utils/boardCsv';
import { rowsFromBoardFile } from '../../src/utils/boardImport';
import { parseProspectCSV } from '../../src/utils/prospects';

/** What Add Players or a board file says about a player is that person's remark on them. */
const said = id => remarksFor(myVoice(), id).map(r => [r.kind, r.text, r.seasonId]);
const row = (id, more) => ({ id, strengths: [], weaknesses: [], notes: [], ...more });

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await openEvaluations(['p_1', 'p_2']);
});

describe('remarks that come with reviewed rows', () => {
    it('are stored on each player, in this person\x27s voice, for the season worked in', async () => {
        const stored = await addRemarks(myVoice(), [
            row('p_1', { strengths: ['Bends the corner'], weaknesses: ['Stiff'], notes: ['Seen live'] }),
            row('p_2', { notes: ['Small school'] }),
            row('p_3'),
        ], 's_2026');

        expect(stored).toBe(true);
        expect(said('p_1')).toEqual([['strength', 'Bends the corner', 's_2026'], ['weakness', 'Stiff', 's_2026'], ['note', 'Seen live', 's_2026']]);
        expect(said('p_2')).toEqual([['note', 'Small school', 's_2026']]);
        expect(said('p_3')).toEqual([]);
    });

    it('are not said twice: not by a second import, not by two rows, not in another season', async () => {
        const rows = [row('p_1', { strengths: ['Bends the corner'] }), row('p_1', { strengths: ['Bends the corner '], notes: ['Bends the corner'] })];
        await addRemarks(myVoice(), rows, 's_2026');
        await addRemarks(myVoice(), rows, 's_2027');

        expect(said('p_1')).toEqual([['strength', 'Bends the corner', 's_2026'], ['note', 'Bends the corner', 's_2026']]);
    });

    it('come back from a board file of one\x27s own, typed or exported', async () => {
        await addRemarks(myVoice(), [row('p_1', { strengths: ['Bends the corner'], notes: ['Seen live'] })], 's_2026');
        const csv = exportBoardCSV([{ id: 'p_1', name: 'One', position: 'EDGE', round: 1, tier: 1 }],
            { remarksFor: p => remarksFor(myVoice(), p.id) });
        const before = said('p_1');

        for (const read of [rowsFromBoardFile, parseProspectCSV]) {
            globalThis.resetStorage();
            repository.invalidate();
            await openEvaluations(['p_1']);
            await addRemarks(myVoice(), read(csv), 's_2026');
            expect(said('p_1')).toEqual(before);
        }
    });
});
