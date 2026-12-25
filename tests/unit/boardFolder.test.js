import { describe, it, expect } from 'vitest';
import { boardsFromFolder } from '../../src/utils/boardFolder';

const file = 'id,name,position,school,group\np_1,Caleb Downs,S,Ohio State,1.1\n';

describe('a season folder of board files', () => {
    it('makes one board per csv file, the consensus first and shared', () => {
        const boards = boardsFromFolder({ 'ryan.csv': file, 'Big Sam.CSV': file, 'consensus.csv': file, 'notes.txt': 'x' });
        expect(boards.map(b => [b.slug, b.label, b.shared])).toEqual([
            ['consensus', 'Consensus', true], ['big-sam', 'Big Sam', false], ['ryan', 'Ryan', false],
        ]);
        expect(boards[0].rows).toHaveLength(1);
    });
});
