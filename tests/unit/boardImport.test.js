import { describe, it, expect } from 'vitest';
import { rowsFromBoardFile } from '../../src/utils/boardImport';

describe('a board file', () => {
    it('becomes review rows that keep the order within each tier', () => {
        const rows = rowsFromBoardFile('group,name,position\n1.1,First,QB\n,Second,WR\n2.1,Third,RB');
        expect(rows.map(r => [r.name, r.round, r.tier])).toEqual([['First', '1', '1'], ['Second', '1', '1'], ['Third', '2', '1']]);
        expect(rows[0].withinGroup).toBeLessThan(rows[1].withinGroup);
    });

    it('keeps an id, and leaves somebody without a tier unplaced', () => {
        const [row] = rowsFromBoardFile('id,name,position,school,tag\np_1,Somebody,QB,Iowa,like');
        expect(row).toMatchObject({ id: 'p_1', tag: 'like', round: '', withinGroup: null });
    });
});
